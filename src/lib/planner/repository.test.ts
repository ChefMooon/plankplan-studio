import { describe, expect, it } from 'vitest';
import { createProject } from './storage';
import { projectRepository } from './repository.indexeddb';
import { importProject } from './model';

describe('per-project IndexedDB repository', () => {
  it('keeps strict import and unsupported recovery candidates untouched for export', async () => {
    for (const [sourceKind, document] of [['import', { schemaVersion: 1, id: 'bad-import', name: 'Bad', unitSystem: 'metric', kerf: { um: 0 }, trim: { um: 0 }, parts: [], materials: [{ id: 'm', name: 'Wood', stocks: [{ id: 's', name: 'Board', length: { um: 1 }, ownedQuantity: 0, thicknessUm: 0 }] }], updatedAt: '2026-10-22T00:00:00.000Z' }], ['unsupported-document', { schemaVersion: 99 }]] as const) {
      const raw=JSON.stringify([document]); const bytes=new TextEncoder().encode(raw); const recoveryId=`${sourceKind}:candidate`;
      await projectRepository.putRecovery({recoveryId,namespaceId:'local',sourceKind,sourceBytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),status:'available',observedAt:new Date().toISOString()});
      expect(await projectRepository.restoreRecovery(recoveryId)).toEqual({restored:0,remaining:1});
      expect(await projectRepository.exportRecovery(recoveryId).then(blob=>blob?.text())).toBe(raw);
    }
  });
  it('restores mixed recovery records by index, preserves original bytes, and reimports a repaired backup', async () => {
    const good=createProject('Valid import candidate');
    const bad={schemaVersion:1,id:'bad-stock-backup',name:'Bad stock backup',unitSystem:'metric',kerf:{um:0},trim:{um:0},parts:[],materials:[{id:'m',name:'Wood',stocks:[{id:'s',name:'Board',length:{um:10},ownedQuantity:0,widthUm:-1}]}],updatedAt:'2026-10-22T00:00:00.000Z'};
    const raw=JSON.stringify([good,bad]); const bytes=new TextEncoder().encode(raw); const recoveryId='import:mixed-candidates';
    await projectRepository.putRecovery({recoveryId,namespaceId:'local',sourceKind:'import',sourceBytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),status:'available',observedAt:new Date().toISOString()});
    expect(await projectRepository.restoreRecovery(recoveryId)).toEqual({restored:1,remaining:1});
    expect(await projectRepository.restoreRecovery(recoveryId)).toEqual({restored:0,remaining:1});
    expect(await projectRepository.exportRecovery(recoveryId).then(blob=>blob?.text())).toBe(raw);
    expect(()=>importProject(JSON.stringify(bad))).toThrow(/stocks\[0\]\.widthUm/);
    const repaired=importProject(JSON.stringify({...bad,materials:[{...bad.materials[0],stocks:[{...bad.materials[0].stocks[0],widthUm:25}]}]}));
    expect(repaired.materials[0].stocks[0].widthUm).toBe(25);
  });
  it('creates and reopens a v3 project with a generation token', async () => {
    const project = createProject('Repository test');
    const created = await projectRepository.create('local', project);
    expect(created).toMatchObject({ ok: true, token: { localGeneration: 1 } });
    expect(await projectRepository.list('local')).toMatchObject({ ok: true });
    if (!created.ok) return;
    const opened = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(opened).toMatchObject({ ok: true, token: { localGeneration: 1 }, value: { name: 'Repository test', schemaVersion: 3 } });
  });

  it('rejects a stale generation without replacing a project', async () => {
    const project = createProject('Generation test');
    const created = await projectRepository.create('local', project);
    if (!created.ok) throw new Error('create failed');
    const first = await projectRepository.save({ namespaceId: 'local', projectId: project.id }, { ...project, name: 'First save' }, created.token);
    expect(first.ok).toBe(true);
    const stale = await projectRepository.save({ namespaceId: 'local', projectId: project.id }, { ...project, name: 'Stale save' }, created.token);
    expect(stale).toMatchObject({ ok: false, kind: 'conflict' });
    expect(await projectRepository.delete({ namespaceId: 'local', projectId: project.id }, created.token)).toMatchObject({ok:false,kind:'conflict'});
    expect(await projectRepository.get({namespaceId:'local',projectId:project.id})).toMatchObject({ok:true,value:{name:'First save'},token:{localGeneration:2}});
  });

  it('keeps commits to different project identities independent', async () => {
    const first=createProject('Independent one'), second=createProject('Independent two');
    const a=await projectRepository.create('local',first), b=await projectRepository.create('local',second);
    if(!a.ok||!b.ok)throw new Error('create failed');
    const saved=await projectRepository.save({namespaceId:'local',projectId:first.id},{...first,name:'Changed one'},a.token);
    expect(saved.ok).toBe(true);
    expect(await projectRepository.get({namespaceId:'local',projectId:second.id})).toMatchObject({ok:true,value:{name:'Independent two'},token:{localGeneration:1}});
  });

  it('reports unavailable storage instead of returning an empty library', async () => {
    const original=globalThis.indexedDB;
    Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:undefined});
    try { expect(await projectRepository.list('local')).toEqual({ok:false,kind:'storage-failure',issues:[]}); }
    finally { Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:original}); }
  });
});
