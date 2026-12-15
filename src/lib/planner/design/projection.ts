import { normalizeProjectDocument, type Part, type Project } from '../model';
import type { DesignDocumentV1, ProjectionSnapshot, Sources } from './schema';
import { scaleDimensionUm } from './geometry';

export type ProjectionRow = { key: string; cutlistId: string; sources: Sources; fields: Omit<Part,'id'|'group'|'notes'|'cutlistId'> & { cutlistId: string; crossSection?: Part['crossSection'] }; designThicknessUm: number };
export type FieldName = 'name'|'materialId'|'length'|'width'|'crossSection'|'grainLocked'|'quantity';
export type RowChange = { kind:'add'|'update'|'remove'|'split'|'merge'; rowKey:string; partId?:string; relatedPartIds?:string[]; sources?:Sources; fields?:ProjectionRow['fields']; conflicts: FieldName[]; manualFields: FieldName[]; changedFields: FieldName[]; requiresDisposition:boolean };
export type ProjectionPreview = { cutlistId:string; editSequence:number; localGeneration:number; rows:ProjectionRow[]; changes:RowChange[]; reservedIds:Record<string,string> };
export type RowDecision = { fieldChoices?: Partial<Record<FieldName,'manual'|'design'>>; disposition?: 'apply'|'keep'|'detach'|'remove'; partId?:string };
const fields: FieldName[]=['name','materialId','length','width','crossSection','grainLocked','quantity'];
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord).filter(k => aRecord[k] !== undefined);
  const bKeys = Object.keys(bRecord).filter(k => bRecord[k] !== undefined);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(k => Object.prototype.hasOwnProperty.call(bRecord, k) && bRecord[k] !== undefined && deepEqual(aRecord[k], bRecord[k]));
}
const eq=deepEqual;
const srcKey=(s:Sources)=>`${s.definitionId}:${[...s.instanceIds].sort().join(',')}`;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;

export function projectEligibleRows(project: Project, cutlistId = project.cutlists?.[0]?.id ?? 'default-cutlist'): ProjectionRow[] {
  const design=project.design; if(!design)return [];
  const definitions=new Map(design.definitions.map(d=>[d.id,d])); const materials=new Map(project.materials.map(m=>[m.id,m.type]));
  const groups=new Map<string,ProjectionRow>();
  for(const instance of design.instances){
    const allowed=instance.projectionCutlistIds??[project.cutlists?.[0]?.id ?? 'default-cutlist'];
    if(!allowed.includes(cutlistId)||instance.projectionExcluded&&cutlistId===(project.cutlists?.[0]?.id ?? 'default-cutlist')||instance.projectionExcludedCutlistIds?.includes(cutlistId))continue;
    const def=definitions.get(instance.definitionId), spec=def?.cutSpec;
    if(!def||!spec||spec.confirmation!=='confirmed')continue;
    const materialId=instance.materialId??def.materialId, kind=materialId?materials.get(materialId):undefined;
    if(!materialId||!kind||spec.kind==='board'&&kind!=='linear'||spec.kind==='panel'&&kind!=='sheet'||kind==='linear'&&spec.grainAxis!=='length')continue;
    const scales=instance.scalePpm;
    const length=scaleDimensionUm(spec.lengthUm,scales[0]), width=scaleDimensionUm(spec.widthUm,scales[1]), thickness=scaleDimensionUm(spec.thicknessUm,scales[2]);
    let partLength=length, partWidth:Part['width'], grainLocked:Part['grainLocked'];
    if(kind==='linear') partWidth=undefined;
    else if(spec.grainAxis==='width'){partLength=width;partWidth={um:length};grainLocked=true;}
    else {partWidth={um:width};grainLocked=spec.grainAxis==='length';}
    const crossSection=kind==='linear'?{width:{um:width},thickness:{um:thickness}}:undefined;
    const key=JSON.stringify([cutlistId,def.id,materialId,partLength,partWidth,thickness,crossSection,grainLocked]);
    const old=groups.get(key); const instanceIds=old?[...old.sources.instanceIds,instance.id]:[instance.id];
    const partFields={cutlistId,name:def.name,materialId,length:{um:partLength},...(partWidth?{width:partWidth}:{}),...(crossSection?{crossSection}:{}),...(grainLocked!==undefined?{grainLocked}:{}),quantity:instanceIds.length};
    groups.set(key,{key,cutlistId,sources:{definitionId:def.id,instanceIds},fields:partFields,designThicknessUm:thickness});
  }
  return [...groups.values()].sort((a,b)=>cmp(a.key,b.key));
}

function snapshotOf(sources:Sources, part:Part):ProjectionSnapshot { return {sources:{definitionId:sources.definitionId,instanceIds:[...sources.instanceIds]},fields:{name:part.name,materialId:part.materialId,length:part.length,...(part.width?{width:part.width}:{}),...(part.crossSection?{crossSection:part.crossSection}:{}),...(part.grainLocked!==undefined?{grainLocked:part.grainLocked}:{}),quantity:part.quantity}}; }
function valueFor(part:Part|undefined,key:FieldName):unknown { return part?.[key]; }

export function createProjectionPreview(project:Project,editSequence:number,localGeneration:number,reserveId:(row:ProjectionRow)=>string,cutlistId=project.cutlists?.[0]?.id??'default-cutlist'):ProjectionPreview {
  const rows=projectEligibleRows(project,cutlistId), links=project.design?.partLinks??{}, parts=new Map(project.parts.filter(p=>p.cutlistId===cutlistId).map(p=>[p.id,p]));
  const tracked=Object.entries(links).filter(([id,link])=>(link.cutlistId??project.parts.find(p=>p.id===id)?.cutlistId??project.cutlists?.[0]?.id??'default-cutlist')===cutlistId).map(([id,link])=>[id,link,link.state==='active'?link.current:link.current??link.lastApplied.sources] as const).sort(([a],[b])=>cmp(a,b));
  const trackedById=new Map(tracked.map(([id,link])=>[id,link]));
  const trackedSrcKeys=new Map(tracked.map(([id,,sources])=>[id,srcKey(sources)]));
  const exactBySrcKey=new Map<string,string[]>(), pendingBySrcKey=new Map<string,string[]>();
  for(const [id,link] of trackedById){
    const key=trackedSrcKeys.get(id)!;
    const index=link.state==='pending-part-deletion'?pendingBySrcKey:exactBySrcKey;
    const ids=index.get(key)??[]; ids.push(id); index.set(key,ids);
  }
  const rowsByDefinition=new Map<string,Map<string,number[]>>();
  rows.forEach((row,index)=>{
    let byInstance=rowsByDefinition.get(row.sources.definitionId);
    if(!byInstance){byInstance=new Map();rowsByDefinition.set(row.sources.definitionId,byInstance);}
    for(const instanceId of row.sources.instanceIds){
      const indices=byInstance.get(instanceId)??[];indices.push(index);byInstance.set(instanceId,indices);
    }
  });
  const linkedRows=new Map<string,number[]>(), rowLinks=new Map<number,string[]>(rows.map((_,index)=>[index,[]]));
  for(const [id,link,sources] of tracked){
    const byInstance=rowsByDefinition.get(sources.definitionId), indices=new Set<number>();
    for(const instanceId of sources.instanceIds)for(const index of byInstance?.get(instanceId)??[])indices.add(index);
    const linked=[...indices].sort((a,b)=>a-b);linkedRows.set(id,linked);
    if(link.state!=='pending-part-deletion')for(const index of linked)rowLinks.get(index)!.push(id);
  }
  const siblingKeys=new Map<string,string[]>();
  for(const [id,indices] of linkedRows)siblingKeys.set(id,indices.map(index=>rows[index].key).sort(cmp));
  const changes:RowChange[]=[], reservedIds:Record<string,string>={}, reused=new Set<string>();
  rows.forEach((row,index)=>{
    const rowSrc=srcKey(row.sources);
    const exactId=exactBySrcKey.get(rowSrc)?.find(id=>!reused.has(id));
    const candidates=rowLinks.get(index)??[];
    const splitFrom=candidates.filter(id=>(linkedRows.get(id)?.length??0)>1), merging=candidates.length>1;
    const related=merging?candidates:[...new Set([...candidates,...splitFrom])];
    let partId=exactId; if(partId)reused.add(partId);
    else if(related.length){const primary=related.reduce((lowest,id)=>cmp(id,lowest)<0?id:lowest);const siblings=siblingKeys.get(primary)??[];if((siblings.length<=1||siblings[0]===row.key)&&!reused.has(primary)){partId=primary;reused.add(primary);}}
    const deletedIds=pendingBySrcKey.get(rowSrc)??[];
    deletedIds.forEach(id=>reused.add(id));
    const kind:RowChange['kind']=merging?'merge':splitFrom.length?'split':exactId||related.length?'update':'add';
    if(!partId&&!related.length)partId=undefined;
    if(partId){const linked=trackedById.get(partId),part=parts.get(partId);const changedFields=fields.filter(f=>!eq(valueFor(part,f),valueFor(row.fields as Part,f)));const unchangedExact=Boolean(exactId)&&linked?.state==='active'&&linked.cutlistId!==undefined&&srcKey(linked.current)===rowSrc&&srcKey(linked.lastApplied.sources)===rowSrc&&fields.every(f=>eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f)))&&Boolean(part)&&changedFields.length===0&&!related.some(id=>id!==partId)&&deletedIds.length===0&&kind==='update';if(unchangedExact)return;const conflicts=linked?fields.filter(f=>!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(part,f))&&!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f))):[];const manualFields=linked?fields.filter(f=>!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(part,f))&&(!eq(valueFor(part,f),valueFor(row.fields as Part,f))||!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f)))):[];changes.push({kind,rowKey:row.key,partId,...(related.length?{relatedPartIds:related}:{}),sources:row.sources,fields:row.fields,changedFields,conflicts,manualFields,requiresDisposition:true});
    }else{const fresh=reserveId(row);reservedIds[row.key]=fresh;changes.push({kind,rowKey:row.key,...(related.length||deletedIds.length?{relatedPartIds:[...new Set([...related,...deletedIds])]}:{}),sources:row.sources,fields:row.fields,conflicts:[],manualFields:[],changedFields:fields,requiresDisposition:true});}
  });
  const mergedAway=new Set(changes.filter(change=>change.kind==='merge').flatMap(change=>(change.relatedPartIds??[]).filter(id=>id!==change.partId)));
  for(const [id,,sources] of tracked)if(!reused.has(id)&&!mergedAway.has(id))changes.push({kind:'remove',rowKey:`removed:${id}`,partId:id,sources,conflicts:[],manualFields:[],changedFields:[],requiresDisposition:true});
  return {cutlistId,editSequence,localGeneration,rows,changes,reservedIds};
}

export function isProjectionPreviewCurrent(preview:ProjectionPreview,editSequence:number,localGeneration:number){return preview.editSequence===editSequence&&preview.localGeneration===localGeneration;}

export type ApplyIntent = { parts:Part[]; design:DesignDocumentV1; consumedPreview:{editSequence:number;localGeneration:number} };
export function createApplyIntent(project:Project,preview:ProjectionPreview,decisions:Record<string,RowDecision>,current:{editSequence:number;localGeneration:number}):ApplyIntent {
  if(!isProjectionPreviewCurrent(preview,current.editSequence,current.localGeneration))throw new Error('stale-preview');
  const unresolved=preview.changes.filter(c=>!decisions[c.rowKey]?.disposition||c.conflicts.some(field=>!decisions[c.rowKey].fieldChoices?.[field])); if(unresolved.length)throw new Error('unresolved-projection-conflict');
  const base=normalizeProjectDocument(project);
  if(!base.design)throw new Error('missing-design');
  let nextParts=[...base.parts]; const links={...base.design.partLinks};
  const excluded=new Set<string>(), included=new Set<string>();
  for(const change of preview.changes){const decision=decisions[change.rowKey]??{disposition:'apply'}; const row=preview.rows.find(r=>r.key===change.rowKey);
    if(change.kind==='remove'){if(decision.disposition==='keep')continue;if(decision.disposition==='detach'){delete links[change.partId!];continue;} if(decision.disposition!=='remove')throw new Error('removal-disposition-required'); nextParts=nextParts.filter(p=>p.id!==change.partId);delete links[change.partId!];continue;}
    if(decision.disposition==='keep') {
      if(change.kind==='split'&&!change.partId)for(const id of change.sources?.instanceIds??[])excluded.add(id);
      if(change.kind==='add')for(const id of change.sources?.instanceIds??[])excluded.add(id);
      if(change.kind==='split'&&change.partId&&change.sources){const link=links[change.partId];if(link)links[change.partId]={...link,current:change.sources};}
      if(change.kind==='merge'&&change.partId&&change.sources){const link=links[change.partId];if(link)links[change.partId]={...link,current:change.sources};for(const priorId of change.relatedPartIds??[])if(priorId!==change.partId)delete links[priorId];}
      continue;
    }
    if(decision.disposition==='detach'){
      if(change.partId)delete links[change.partId];else for(const id of change.sources?.instanceIds??[])excluded.add(id);
      if(change.kind==='merge')for(const priorId of change.relatedPartIds??[])delete links[priorId];continue;
    }
    if(decision.disposition==='remove'){for(const id of [...(change.sources?.instanceIds??[]),...(change.kind!=='split'&&change.partId?links[change.partId]?.lastApplied.sources.instanceIds??[]:[])])excluded.add(id);if(change.partId){nextParts=nextParts.filter(p=>p.id!==change.partId);delete links[change.partId];}if(change.kind==='merge')for(const priorId of change.relatedPartIds??[])if(links[priorId]){nextParts=nextParts.filter(p=>p.id!==priorId);delete links[priorId];}continue;}
    if(!row)continue; const id=change.partId??preview.reservedIds[row.key]; if(!id)throw new Error('missing-reserved-part-id');
    if(change.kind==='merge'&&decision.disposition!=='apply')throw new Error('merge-disposition-required');
    const existing=nextParts.find(p=>p.id===id); let next={...(existing??{}),...structuredClone(row.fields),id} as Part;
    if(existing){ for(const f of fields){if(decision.fieldChoices?.[f]==='manual')next={...next,[f]:existing[f]};} nextParts=nextParts.map(p=>p.id===id?next:p); } else nextParts=[...nextParts,next];
    next.cutlistId=preview.cutlistId;
    const snapshot=snapshotOf(row.sources,{...next,...row.fields}); links[id]={state:'active',cutlistId:preview.cutlistId,current:snapshot.sources,lastApplied:structuredClone(snapshot)};
    row.sources.instanceIds.forEach(sourceId=>included.add(sourceId));
    if(change.kind==='merge')for(const priorId of change.relatedPartIds??[])if(priorId!==id){nextParts=nextParts.filter(p=>p.id!==priorId);delete links[priorId];}
    for(const priorId of change.relatedPartIds??[])if(links[priorId]?.state==='pending-part-deletion')delete links[priorId];
  }
  for(const change of preview.changes)if(['detach','remove'].includes(decisions[change.rowKey]?.disposition??''))for(const id of [...(change.sources?.instanceIds??[]),...(change.kind!=='split'&&change.partId?base.design.partLinks[change.partId]?.lastApplied.sources.instanceIds??[]:[])])excluded.add(id);
  const excludedListIds=new Set(base.design.instances.filter(instance=>excluded.has(instance.id)&&!included.has(instance.id)).map(i=>i.id));
  const instances=base.design.instances.map(instance=>{
    const excludedIds=new Set(instance.projectionExcludedCutlistIds??[]);
    if(excludedListIds.has(instance.id))excludedIds.add(preview.cutlistId);
    if(included.has(instance.id))excludedIds.delete(preview.cutlistId);
    const ids=[...excludedIds].sort();const cleanInstance={...instance};delete cleanInstance.projectionExcludedCutlistIds;return {...cleanInstance,...(ids.length?{projectionExcludedCutlistIds:ids}:{})};
  });
  const validated=normalizeProjectDocument({...base,parts:nextParts,design:{...base.design,instances,partLinks:links}});
  return {parts:validated.parts,design:validated.design!,consumedPreview:{editSequence:preview.editSequence,localGeneration:preview.localGeneration}};
}
