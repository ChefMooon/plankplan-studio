import { describe, expect, it } from 'vitest';
import { getRectangularProfile, metersToUm, rectangleGeometry, rectangularProfileSide, resizeRectangularProfile, scaleDimensionUm, scalePoseKeepingLocalPivot, setExtrusionDistance, transformLocalPoint, validateGeometryTopology } from './geometry';
import { applyDesignCommand as executeDesignCommand, type DesignCommand } from './commands';
import { beginCommandSession, commitCommandSession, commitSessionCommand, createDesignHistory, redoSession, undoSession, updateCommandSession } from './history';
import { createApplyIntent, createProjectionPreview, projectEligibleRows } from './projection';
import { referenceCreateProjectionPreview } from './projection.reference';
import type { Project } from '../model';
import { copyProjectDocument, exportProject, importProject, normalizeProjectDocument } from '../model';

const empty:Project={schemaVersion:3,id:'p',name:'Project',unitSystem:'metric',kerf:{um:0},trim:{um:0},minOffcutLinear:{um:0},minOffcutSheet:{shortSideUm:0,longSideUm:0},currency:'CAD',cutlists:[{id:'default-cutlist',name:'Default'}],planningGroups:[],parts:[],materials:[{id:'wood',name:'Wood',type:'linear',stocks:[]}],createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',design:{schemaVersion:1,definitions:[],instances:[],looseObjects:[],partLinks:{}}};
const applyDesignCommand=(project:Project,command:DesignCommand)=>{
  const result=executeDesignCommand(project,command);
  if(!result.ok||command.type!=='create-board'&&command.type!=='create-panel')return result;
  return executeDesignCommand(result.project,{type:'assign-instances-to-cutlist',instanceIds:[command.id],cutlistId:project.cutlists[0].id,mode:'copy'});
};
const applyReviewed=(project:Project,preview:ReturnType<typeof createProjectionPreview>,editSequence:number,localGeneration:number)=>createApplyIntent(project,preview,Object.fromEntries(preview.changes.map(c=>[c.rowKey,{disposition:'apply' as const,fieldChoices:Object.fromEntries(c.conflicts.map(field=>[field,'design' as const]))}])),{editSequence,localGeneration});

describe('renderer-free design geometry',()=>{
  it('matches the frozen projection oracle across named matching shapes and seeded projects',()=>{
    let state=0x51f15e;
    const next=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state;};
    const shuffle=<T,>(items:T[])=>{
      const shuffled=[...items];
      for(let index=shuffled.length-1;index>0;index--){
        const other=next()%(index+1);
        [shuffled[index],shuffled[other]]=[shuffled[other],shuffled[index]];
      }
      return shuffled;
    };
    const compare=(project:Project,label:string)=>{
      const realCalls:string[]=[], referenceCalls:string[]=[];
      const real=createProjectionPreview(project,7,3,row=>{const id=`${label}-reserved-${realCalls.length}`;realCalls.push(row.key);return id;});
      const reference=referenceCreateProjectionPreview(project,7,3,row=>{const id=`${label}-reserved-${referenceCalls.length}`;referenceCalls.push(row.key);return id;});
      expect(real, label).toEqual(reference);expect(realCalls,label).toEqual(referenceCalls);
      return real;
    };
    const buildDuplicate=()=>{
      const created=applyDesignCommand(empty,{type:'create-board',id:'case-i1',definitionId:'case-d',name:'Case board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
      const duplicate=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'case-i1',id:'case-i2'});if(!duplicate.ok)throw Error(duplicate.message);
      return duplicate.project;
    };
    const buildSplit=()=>{
      const project=buildDuplicate(), initial=createProjectionPreview(project,1,1,()=> 'case-part-a'), applied=applyReviewed(project,initial,1,1);
      const scaled=applyDesignCommand({...project,parts:applied.parts,design:applied.design},{type:'set-instance-transform',instanceId:'case-i2',scalePpm:[2_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!scaled.ok)throw Error(scaled.message);
      return scaled.project;
    };
    const buildMerge=()=>{
      const split=buildSplit(), preview=createProjectionPreview(split,2,1,()=> 'case-part-b');
      const applied=createApplyIntent(split,preview,Object.fromEntries(preview.changes.map(change=>[change.rowKey,{disposition:'apply' as const}])),{editSequence:2,localGeneration:1});
      const restored=applyDesignCommand({...split,parts:applied.parts,design:applied.design},{type:'set-instance-transform',instanceId:'case-i2',scalePpm:[1_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!restored.ok)throw Error(restored.message);
      return restored.project;
    };
    const exactProject=buildDuplicate(), exactInitial=createProjectionPreview(exactProject,1,1,()=> 'exact-part'), exactApplied=applyReviewed(exactProject,exactInitial,1,1);
    const exact={...exactProject,parts:exactApplied.parts,design:exactApplied.design};
    expect(compare(exact,'named-exact').changes).toHaveLength(0);
    const split=compare(buildSplit(),'named-split');expect(split.changes.filter(change=>change.kind==='split')).toHaveLength(2);
    const merge=compare(buildMerge(),'named-merge');expect(merge.changes.some(change=>change.kind==='merge')).toBe(true);
    const pendingLinks={...exact.design!.partLinks};const exactLink=Object.values(pendingLinks)[0];
    if(!exactLink)throw Error('expected exact fixture link');
    const pending={...exact,design:{...exact.design!,partLinks:{...pendingLinks,'pending-part':{...exactLink,state:'pending-part-deletion' as const,reasons:['part-deleted' as const]}}}};
    expect(compare(pending,'named-pending-same-source').changes.some(change=>change.kind==='remove'&&change.partId==='pending-part')).toBe(false);
    const unsetLink={...exactLink,state:'pending-removal' as const,reasons:['source-deleted' as const]};delete (unsetLink as {current?:unknown}).current;
    const unset={...exact,design:{...exact.design!,partLinks:{'unset-current':unsetLink}}};
    expect(compare(unset,'named-current-unset').changes.some(change=>change.kind==='update')).toBe(true);
    const otherCutlist={...exact,design:{...exact.design!,partLinks:{'only-other':{...exactLink,cutlistId:'other-cutlist'}}}};
    expect(compare(otherCutlist,'named-other-cutlist').changes.some(change=>change.kind==='add')).toBe(true);
    const duplicateDefinition=buildSplit();expect(compare(duplicateDefinition,'named-duplicate-definition').rows).toHaveLength(2);
    const unsorted={...exact,design:{...exact.design!,partLinks:Object.fromEntries(Object.entries(exact.design!.partLinks).map(([id,link])=>[id,{...link,current:{definitionId:'case-d',instanceIds:['case-i2','case-i1']}}]))}};
    expect(compare(unsorted,'named-unsorted-instance-ids').changes).toHaveLength(0);
    // A deterministic family exercises exact reuse, unsorted source IDs, shared
    // definitions, split/merge candidates, pending links, and cutlist filtering.
    const generatedKinds=new Set<string>(), generatedStates=new Set<string>();let generatedOtherCutlist=false;
    let generatedSplitCount=0,generatedMergeCount=0,generatedUnsetUpdateCount=0;
    for(let sample=0;sample<240;sample++){
      let project=empty;
      let reserved=0;
      const count=1+next()%5;
      for(let i=0;i<count;i++){
        const id=`i-${sample}-${i}`, definitionId=`d-${sample}-${next()%Math.max(1,count-1)}`;
        const made=applyDesignCommand(project,{type:'create-board',id,definitionId,name:`Board ${definitionId}`,materialId:'wood',lengthUm:100+next()%900,widthUm:20+next()%80,thicknessUm:10});
        if(made.ok)project=made.project;
      }
      if(sample%3===0){const initial=createProjectionPreview(project,1,1,()=>`part-${sample}-${reserved++}`);const applied=applyReviewed(project,initial,1,1);project={...project,parts:applied.parts,design:applied.design};}
      const projectShape=project;
      const links={...project.design!.partLinks};
      for(const [id,link] of Object.entries(links)){
        if((next()%7)===0) links[id]={...link,state:'pending-part-deletion',reasons:['part-deleted'],current:link.current??link.lastApplied.sources};
        else if((next()%5)===0){const sources=link.current??link.lastApplied.sources;links[id]={...link,current:{...sources,instanceIds:[...sources.instanceIds].reverse()}};}
        generatedStates.add(links[id].state);
      }
      const tiedSource=shuffle(Object.values(links))[0];
      if(tiedSource)for(let extra=0;extra<1+next()%3;extra++)links[`tied-${sample}-${extra}`]={...tiedSource,...(tiedSource.current?{current:{...tiedSource.current,instanceIds:shuffle(tiedSource.current.instanceIds)}}:{})};
      if(sample%5===0){const first=Object.values(links)[0];if(first)links[`orphan-${sample}`]={...first,state:'active',current:{definitionId:'orphan-definition',instanceIds:['orphan-instance']},lastApplied:{...first.lastApplied,sources:{definitionId:'orphan-definition',instanceIds:['orphan-instance']}}};}
      if(sample%3===0){const active=Object.entries(links).find(([,link])=>link.state==='active');if(active){const [id,link]=active;links[id]={...link,lastApplied:{...link.lastApplied,fields:{...link.lastApplied.fields,name:'Stale generated name'}}};}}
      if(sample%4===0){const first=Object.values(links)[0];if(first){links[`other-${sample}`]={...first,cutlistId:'other-cutlist'};generatedOtherCutlist=true;}}
      project={...project,design:{...project.design!,partLinks:links}};
      const result=compare(project,`seed-${sample}`);result.changes.forEach(change=>generatedKinds.add(change.kind));
      if(sample%3===0){
        let splitProject=empty;
        const boardCount=2+next()%4;
        for(let board=0;board<boardCount;board++){
          const created=applyDesignCommand(splitProject,{type:'create-board',id:`generated-${sample}-board-${board}`,definitionId:`generated-${sample}-definition-${board}`,name:`Generated ${sample}-${board}`,materialId:'wood',lengthUm:100+next()%900,widthUm:20+next()%80,thicknessUm:10});
          if(created.ok)splitProject=created.project;
        }
        const sourceInstance=splitProject.design!.instances[next()%splitProject.design!.instances.length];
        if(!sourceInstance)throw Error('expected randomized source instance');
        const duplicateId=`generated-duplicate-${sample}`;
        const duplicated=applyDesignCommand(splitProject,{type:'duplicate-instance',sourceId:sourceInstance.id,id:duplicateId});
        if(!duplicated.ok)throw Error(duplicated.message);
        let initialReserved=0;
        const initial=createProjectionPreview(duplicated.project,1,1,()=>`generated-part-${sample}-${initialReserved++}`);
        const applied=applyReviewed(duplicated.project,initial,1,1);
        const saved={...duplicated.project,parts:applied.parts,design:applied.design};
        const scalePpm=2_000_000;
        const scaled=applyDesignCommand(saved,{type:'set-instance-transform',instanceId:duplicateId,scalePpm:[scalePpm,1_000_000,1_000_000],reason:'instance-scaled'});
        if(!scaled.ok)throw Error(scaled.message);
        splitProject=scaled.project;
        let mergeProject=splitProject;
        let mergeReserved=0;
        const splitPreview=createProjectionPreview(mergeProject,2,1,()=>`generated-merge-part-${sample}-${mergeReserved++}`);
        const splitApplied=createApplyIntent(mergeProject,splitPreview,Object.fromEntries(splitPreview.changes.map(change=>[change.rowKey,{disposition:'apply' as const}])),{editSequence:2,localGeneration:1});
        mergeProject={...mergeProject,parts:splitApplied.parts,design:splitApplied.design};
        const restored=applyDesignCommand(mergeProject,{type:'set-instance-transform',instanceId:duplicateId,scalePpm:[1_000_000,1_000_000,1_000_000],reason:'instance-scaled'});
        if(!restored.ok)throw Error(restored.message);
        mergeProject=restored.project;
        const withTiedLinks=(fixture:Project,prefix:string)=>{
          const shuffled=shuffle(Object.entries(fixture.design!.partLinks));
          const source=shuffled[0]?.[1];
          if(!source)return fixture;
          const partLinks={...fixture.design!.partLinks};
          for(let extra=0;extra<1+next()%3;extra++){
            const tiedLink={...source,state:'pending-part-deletion' as const,reasons:['part-deleted' as const]};
            if(source.current)tiedLink.current={...source.current,instanceIds:shuffle(source.current.instanceIds)};
            partLinks[`${prefix}-tied-${sample}-${extra}`]=tiedLink;
          }
          const shuffledWithTies=shuffle(Object.entries(partLinks));
          return {...fixture,design:{...fixture.design!,partLinks:Object.fromEntries(shuffledWithTies)}};
        };
        splitProject=withTiedLinks(splitProject,'split');
        mergeProject=withTiedLinks(mergeProject,'merge');
        for(const [label,fixture] of [['split',splitProject],['merge',mergeProject]] as const){
          const generated=compare(fixture,`seed-${sample}-${label}`);
          generated.changes.forEach(change=>generatedKinds.add(change.kind));
          const outcomeCount=generated.changes.filter(change=>change.kind===label).length;
          if(label==='split')generatedSplitCount+=outcomeCount;
          else generatedMergeCount+=outcomeCount;
          expect(outcomeCount,`${label} oracle outcome count in randomized ${label} sample ${sample}`).toBeGreaterThan(0);
        }
        const unsetLinkSource=Object.values(projectShape.design!.partLinks)[0];
        if(unsetLinkSource){
          const unsetLink={...unsetLinkSource,state:'pending-removal' as const,reasons:['source-deleted' as const]};
          delete (unsetLink as {current?:unknown}).current;
          const unsetKey=Object.keys(projectShape.design!.partLinks)[0];
          const unsetLinks={...projectShape.design!.partLinks};
          const tiedEntry=Object.entries(unsetLinks).find(([id])=>id!==unsetKey);
          if(tiedEntry){
            const [,tiedSource]=tiedEntry;
            for(let extra=0;extra<1+next()%3;extra++)unsetLinks[`unset-tied-${sample}-${extra}`]={...tiedSource,state:'pending-part-deletion',reasons:['part-deleted'],...(tiedSource.current?{current:{...tiedSource.current,instanceIds:shuffle(tiedSource.current.instanceIds)}}:{})};
          }
          unsetLinks[unsetKey]=unsetLink;
          const shuffledLinks=shuffle(Object.entries(unsetLinks));
          const fixture={...projectShape,design:{...projectShape.design!,partLinks:Object.fromEntries(shuffledLinks)}};
          const generated=compare(fixture,`seed-${sample}-current-unset`);
          generated.changes.forEach(change=>generatedKinds.add(change.kind));
          const updatedUnset=generated.changes.some(change=>change.kind==='update'&&change.partId===unsetKey);
          const unsetOutcomeCount=generated.changes.filter(change=>change.kind==='update'&&change.partId===unsetKey).length;
          expect(updatedUnset,`update from unset current in randomized sample ${sample}`).toBe(true);
          generatedUnsetUpdateCount+=unsetOutcomeCount;
        }
      }
    }
    for(const kind of ['add','remove','update','split','merge'])expect(generatedKinds).toContain(kind);
    expect(generatedSplitCount,'oracle produced generated split changes').toBeGreaterThan(0);
    expect(generatedMergeCount,'oracle produced generated merge changes').toBeGreaterThan(0);
    expect(generatedUnsetUpdateCount,'oracle produced generated updates from unset current links').toBeGreaterThan(0);
    expect([...generatedStates]).toContain('active');expect([...generatedStates]).toContain('pending-part-deletion');expect(generatedOtherCutlist).toBe(true);
  });
  it('stores design groups as explicit instance snapshots and removes deleted references',()=>{
    const made=applyDesignCommand(empty,{type:'create-board',id:'board-1',definitionId:'def-1',name:'Board',lengthUm:1000,widthUm:500,thicknessUm:20});
    expect(made.ok).toBe(true);if(!made.ok)return;
    const grouped=applyDesignCommand(made.project,{type:'create-design-group',id:'group-1',name:'Door set',instanceIds:['board-1']});
    expect(grouped.ok).toBe(true);if(!grouped.ok)return;
    const later=applyDesignCommand(grouped.project,{type:'duplicate-instance',sourceId:'board-1',id:'board-2'});
    expect(later.ok).toBe(true);if(!later.ok)return;
    expect(later.project.design?.groups?.[0]).toEqual({id:'group-1',name:'Door set',instanceIds:['board-1']});
    const removed=applyDesignCommand(later.project,{type:'delete-instance',instanceId:'board-1'});
    expect(removed.ok).toBe(true);if(removed.ok)expect(removed.project.design?.groups?.[0].instanceIds).toEqual([]);
  });
  it('detects and resizes axis-aligned rectangular profiles while preserving IDs and the anchored opposite edge',()=>{
    const geometry=rectangleGeometry(100,80,p=>`${p}-${Math.random()}`,20);const ids=geometry.vertices.map(vertex=>vertex.id);const faceId=geometry.faces[0].id;
    expect(getRectangularProfile(geometry)).toMatchObject({minX:0,maxX:100,minY:0,maxY:80,depthUm:20});
    expect(rectangularProfileSide(geometry,[0.0001,0.00004,0.01],[1,0,0])).toEqual({axis:'x',side:1});
    const resized=resizeRectangularProfile(geometry,{lengthUm:120,widthUm:60,depthUm:30},{axis:'x',side:1});
    expect(resized.vertices.map(vertex=>vertex.id)).toEqual(ids);expect(resized.faces[0].id).toBe(faceId);expect(resized.vertices.map(vertex=>vertex.positionUm)).toContainEqual([0,0,0]);expect(resized.vertices.map(vertex=>vertex.positionUm)).toContainEqual([120,60,0]);expect(resized.extrusions[0].distanceUm).toBe(30);
    expect(resizeRectangularProfile(geometry,{lengthUm:120,widthUm:80},{axis:'x',side:-1}).vertices.map(vertex=>vertex.positionUm)).toContainEqual([-20,0,0]);
  });
  it('rejects non-rectangular profiles and flat-profile depth anchoring',()=>{
    const geometry=rectangleGeometry(100,80,p=>`${p}-${Math.random()}`);geometry.vertices[2].positionUm[0]=90;
    expect(getRectangularProfile(geometry)).toBeUndefined();expect(()=>resizeRectangularProfile(geometry,{lengthUm:120,widthUm:80})).toThrow('Unsupported rectangular profile');
    expect(()=>resizeRectangularProfile(rectangleGeometry(100,80,p=>`${p}-${Math.random()}`),{lengthUm:100,widthUm:80,depthUm:10},{axis:'z',side:1})).toThrow('no opposite extrusion face');
  });
  it('rounds positive half-micrometers upward and composes scale before pose',()=>{
    expect(scaleDimensionUm(3,500_000)).toBe(2);
    expect(transformLocalPoint([1_000_000,0,0],{positionUm:[10,0,0],rotation:[0,0,0,1]},[2_000_000,1_000_000,1_000_000])).toEqual([2_000_010,0,0]);
    expect(validateGeometryTopology(rectangleGeometry(10,5,p=>`${p}-${Math.random()}`))).toEqual([]);
    expect(metersToUm(0.0000005)).toBe(1);expect(metersToUm(-0.0000005)).toBe(-1);
    const pivoted=scalePoseKeepingLocalPivot({positionUm:[0,0,0],rotation:[0,0,0,1]},[1_000_000,1_000_000,1_000_000],[2_000_000,1_000_000,1_000_000],[10,0,0]);
    expect(transformLocalPoint([10,0,0],pivoted,[2_000_000,1_000_000,1_000_000])).toEqual([10,0,0]);
  });
  it('rejects an open/nonplanar invalid profile without altering the input project',()=>{
    const before=empty; const result=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',lengthUm:100,widthUm:50,thicknessUm:20});
    expect(result.ok).toBe(true); if(!result.ok)return;
    const bad={...result.project.design!.definitions[0].geometry,edges:[]};
    const rejected=applyDesignCommand(result.project,{type:'set-geometry',definitionId:'d',geometry:bad});
    expect(rejected.ok).toBe(false); expect(rejected.project).toBe(result.project); expect(before.design!.definitions).toHaveLength(0);
  });
  it('rejects out-of-bound effective dimensions without changing valid project state',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Maximum',lengthUm:1_000_000_000,widthUm:1,thicknessUm:1});expect(created.ok).toBe(true);if(!created.ok)return;
    const invalid=applyDesignCommand(created.project,{type:'set-instance-transform',instanceId:'i',scalePpm:[2_000_000,1_000_000,1_000_000]});
    expect(invalid.ok).toBe(false);expect(invalid.project).toBe(created.project);
  });
  it('enforces one-micrometer planarity tolerance and rejects self-crossing loops',()=>{
    const ids=(p:string)=>`${p}-${Math.random()}`;const planar=rectangleGeometry(100,100,ids);
    planar.vertices[2].positionUm[2]=1;expect(validateGeometryTopology(planar)).toEqual([]);
    planar.vertices[2].positionUm[2]=200;expect(validateGeometryTopology(planar)).toContain('face:'+planar.faces[0].id+':nonplanar');
    const bow=rectangleGeometry(100,100,ids);bow.faces[0].vertexIds=[bow.faces[0].vertexIds[0],bow.faces[0].vertexIds[2],bow.faces[0].vertexIds[1],bow.faces[0].vertexIds[3]];
    expect(validateGeometryTopology(bow).some(e=>e.includes('self-intersection')||e.includes(':open')||e.includes(':degenerate'))).toBe(true);
  });
  it('rejects push-pull sign changes that move an existing cap through its base',()=>{
    const geometry=rectangleGeometry(100,100,p=>`${p}-${Math.random()}`,10);
    expect(()=>setExtrusionDistance(geometry,geometry.faces[0].id,-1,'x')).toThrow('cannot cross');
  });
});

describe('commands and history',()=>{
  it('leaves newly created components unassigned until a list is chosen',()=>{
    const created=executeDesignCommand(empty,{type:'create-board',id:'new-instance',definitionId:'new-definition',name:'Unassigned board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});
    expect(created.ok).toBe(true);if(!created.ok)return;
    expect(created.project.design!.instances[0].projectionCutlistIds).toEqual([]);
    expect(projectEligibleRows(created.project,'default-cutlist')).toEqual([]);
  });
  it('creates a board as one reversible command',()=>{
    const committed=commitSessionCommand(createDesignHistory(),empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',lengthUm:100,widthUm:50,thicknessUm:20});
    expect(committed.project.design!.definitions[0].cutSpec?.confirmation).toBe('confirmed');
    const undone=undoSession(committed.history,committed.project); expect(undone.project).toBe(empty);
    expect(redoSession(undone.history,undone.project).project).toBe(committed.project);
  });
  it('updates primitive dimensions with its geometry and confirmation in one command',()=>{
    const created=applyDesignCommand(empty,{type:'create-panel',id:'i',definitionId:'d',name:'Panel',lengthUm:100,widthUm:50,thicknessUm:20});if(!created.ok)throw Error(created.message);
    const resized=applyDesignCommand(created.project,{type:'set-primitive-dimensions',definitionId:'d',lengthUm:120,widthUm:60,thicknessUm:25});expect(resized.ok).toBe(true);if(!resized.ok)return;
    expect(resized.project.design!.definitions[0].cutSpec).toMatchObject({lengthUm:120,widthUm:60,thicknessUm:25,confirmation:'confirmed'});
    expect(resized.project.design!.definitions[0].geometry.vertices.map(v=>v.positionUm)).toContainEqual([120,60,0]);
  });
  it('keeps the opposite box face fixed for each shared instance when resizing a side',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',lengthUm:100,widthUm:50,thicknessUm:20});if(!created.ok)throw Error(created.message);
    const duplicated=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'i',id:'i2'});if(!duplicated.ok)throw Error(duplicated.message);
    const resized=applyDesignCommand(duplicated.project,{type:'set-primitive-dimensions',definitionId:'d',lengthUm:120,widthUm:50,thicknessUm:20,anchor:{axis:'x',side:1}});expect(resized.ok).toBe(true);if(!resized.ok)return;
    for(const instance of resized.project.design!.instances){const fixedLocal: [number,number,number]=[-60,0,0];const fixedWorld=transformLocalPoint(fixedLocal,instance.pose,instance.scalePpm)[0];expect(fixedWorld).toBe(instance.id==='i'?-50:99_950);}
    expect(resized.project.design!.definitions[0].cutSpec?.lengthUm).toBe(120);
  });
  it('erases loose faces with their extrusion and rejects erasing a supporting edge alone',()=>{
    const geometry=rectangleGeometry(30,20,p=>`${p}-${Math.random()}`,10);
    const loose={id:'solid',name:'Solid',geometry,pose:{positionUm:[0,0,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number]},scalePpm:[1_000_000,1_000_000,1_000_000] as [number,number,number],appearance:{color:'#123456'},hidden:false,locked:false};
    const created=applyDesignCommand(empty,{type:'create-loose',object:loose});if(!created.ok)throw Error(created.message);
    const rejected=applyDesignCommand(created.project,{type:'erase-loose-geometry',objectId:'solid',target:'edge',elementId:geometry.edges[0].id});expect(rejected.ok).toBe(false);expect(rejected.project).toBe(created.project);
    const erased=applyDesignCommand(created.project,{type:'erase-loose-geometry',objectId:'solid',target:'face',elementId:geometry.faces[0].id});expect(erased.ok).toBe(true);if(!erased.ok)return;
    expect(erased.project.design!.looseObjects[0].geometry.faces).toHaveLength(0);expect(erased.project.design!.looseObjects[0].geometry.extrusions).toHaveLength(0);
  });
  it('pushes and pulls a loose face through one undoable geometry command',()=>{
    const geometry=rectangleGeometry(30,20,p=>`${p}-${Math.random()}`);
    const object={id:'push-pull-loose',name:'Panel',geometry,pose:{positionUm:[0,0,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number]},scalePpm:[1_000_000,1_000_000,1_000_000] as [number,number,number],appearance:{color:'#123456'},hidden:false,locked:false};
    const created=applyDesignCommand(empty,{type:'create-loose',object});if(!created.ok)throw Error(created.message);
    const pushedGeometry=setExtrusionDistance(geometry,geometry.faces[0].id,15,'push-pull-extrusion');
    const pushed=commitSessionCommand(createDesignHistory(),created.project,{type:'set-loose-geometry',objectId:object.id,geometry:pushedGeometry});
    expect(pushed.project.design!.looseObjects[0].geometry.extrusions).toEqual([{id:'push-pull-extrusion',faceId:geometry.faces[0].id,distanceUm:15}]);
    expect(undoSession(pushed.history,pushed.project).project).toBe(created.project);
  });
  it('applies anchored loose rectangular side resizing as one undoable geometry command',()=>{
    const geometry=rectangleGeometry(100,80,p=>`${p}-${Math.random()}`,20);const object={id:'rect-side',name:'Rectangle',geometry,pose:{positionUm:[0,0,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number]},scalePpm:[1_000_000,1_000_000,1_000_000] as [number,number,number],appearance:{color:'#123456'},hidden:false,locked:false};const created=applyDesignCommand(empty,{type:'create-loose',object});if(!created.ok)throw Error(created.message);
    const resizedGeometry=resizeRectangularProfile(geometry,{lengthUm:130,widthUm:80},{axis:'x',side:1});const resized=commitSessionCommand(createDesignHistory(),created.project,{type:'set-loose-geometry',objectId:object.id,geometry:resizedGeometry});
    expect(getRectangularProfile(resized.project.design!.looseObjects[0].geometry)?.maxX).toBe(130);expect(undoSession(resized.history,resized.project).project).toBe(created.project);
  });
  it('applies loose-object transforms and appearance through reversible domain commands',()=>{
    const object={id:'loose-paint',name:'Loose',geometry:rectangleGeometry(30,20,p=>`${p}-${Math.random()}`),pose:{positionUm:[0,0,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number]},scalePpm:[1_000_000,1_000_000,1_000_000] as [number,number,number],appearance:{color:'#123456'},hidden:false,locked:false};
    const created=applyDesignCommand(empty,{type:'create-loose',object});if(!created.ok)throw Error(created.message);
    const painted=applyDesignCommand(created.project,{type:'set-appearance',objectId:object.id,color:'#abcdef'});expect(painted.ok).toBe(true);if(!painted.ok)return;expect(painted.project.design!.looseObjects[0].appearance.color).toBe('#abcdef');
    const transformed=applyDesignCommand(painted.project,{type:'set-loose-transform',objectId:object.id,pose:{positionUm:[5,6,7],rotation:[0,0,0,1]},scalePpm:[2_000_000,2_000_000,2_000_000]});expect(transformed.ok).toBe(true);if(!transformed.ok)return;
    expect(transformed.project.design!.looseObjects[0]).toMatchObject({pose:{positionUm:[5,6,7]},scalePpm:[2_000_000,2_000_000,2_000_000],appearance:{color:'#abcdef'}});
    const history=commitSessionCommand(createDesignHistory(),painted.project,{type:'set-loose-transform',objectId:object.id,pose:{positionUm:[5,6,7],rotation:[0,0,0,1]}});expect(undoSession(history.history,history.project).project).toBe(painted.project);
  });
  it('keeps only the last valid provisional gesture and records one undo entry',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',lengthUm:100,widthUm:50,thicknessUm:20});if(!created.ok)throw Error(created.message);
    const session=beginCommandSession(created.project);
    const first=updateCommandSession(session,{type:'set-instance-transform',instanceId:'i',pose:{positionUm:[10,0,0],rotation:[0,0,0,1]}});
    const invalid=updateCommandSession(first,{type:'set-instance-transform',instanceId:'i',scalePpm:[0,1_000_000,1_000_000]});expect(invalid.valid).toBe(false);expect(invalid.provisional.design!.instances[0].pose.positionUm).toEqual([10,0,0]);
    const repaired=updateCommandSession(invalid,{type:'set-instance-transform',instanceId:'i',scalePpm:[2_000_000,1_000_000,1_000_000]});const committed=commitCommandSession(createDesignHistory(),repaired);
    expect(committed.committed).toBe(true);expect(committed.history.entries).toHaveLength(1);expect(undoSession(committed.history,committed.project).project).toBe(created.project);
  });
  it('retains explicit dimensions while requiring confirmation after geometry edits',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',lengthUm:100,widthUm:50,thicknessUm:20});if(!created.ok)throw Error(created.message);
    const confirmed=applyDesignCommand(created.project,{type:'set-cut-spec',definitionId:'d',cutSpec:{kind:'explicit',lengthUm:111,widthUm:51,thicknessUm:21,grainAxis:'length',confirmation:'confirmed'}});if(!confirmed.ok)throw Error(confirmed.message);
    const edited=applyDesignCommand(confirmed.project,{type:'set-geometry',definitionId:'d',geometry:confirmed.project.design!.definitions[0].geometry});if(!edited.ok)throw Error(edited.message);
    expect(edited.project.design!.definitions[0].cutSpec).toMatchObject({lengthUm:111,confirmation:'requires-confirmation'});
    const reopened=importProject(exportProject(edited.project));expect(reopened.design!.definitions[0].cutSpec).toMatchObject({lengthUm:111,widthUm:51,thicknessUm:21,confirmation:'requires-confirmation'});
  });
  it('makes a loose selection into one shared definition and rejects missing/nested references',()=>{
    const geometry=rectangleGeometry(30,20,p=>`${p}-${Math.random()}`);
    const loose={id:'loose',name:'Profile',geometry,pose:{positionUm:[5,6,7] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number]},scalePpm:[1_000_000,1_000_000,1_000_000] as [number,number,number],appearance:{color:'#123456'},hidden:false,locked:false};
    const created=applyDesignCommand(empty,{type:'create-loose',object:loose});if(!created.ok)throw Error(created.message);
    const second=applyDesignCommand(created.project,{type:'create-loose',object:{...loose,id:'loose2',pose:{...loose.pose,positionUm:[50,0,0]}}});if(!second.ok)throw Error(second.message);
    const component=applyDesignCommand(second.project,{type:'make-component',objectIds:['loose','loose2'],definitionId:'def',instanceId:'instance',name:'Profile'});expect(component.ok).toBe(true);if(!component.ok)return;
    expect(component.project.design!.looseObjects).toHaveLength(0);expect(component.project.design!.instances[0].pose.positionUm).toEqual([0,0,0]);expect(component.project.design!.definitions[0].geometry.vertices[0].positionUm).toEqual([5,6,7]);expect(component.project.design!.definitions[0].geometry.faces).toHaveLength(2);
    expect(applyDesignCommand(component.project,{type:'make-component',objectId:'missing',definitionId:'nested',instanceId:'i2',name:'Bad'}).ok).toBe(false);
  });
});

describe('pure projection preview and atomic intent',()=>{
  it('keeps projection membership, links, and preview/apply changes scoped to each cutlist',()=>{
    const multi={...empty,cutlists:[{id:'default-cutlist',name:'Default'},{id:'second',name:'Second'}]};
    const created=applyDesignCommand(multi,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const copied=applyDesignCommand(created.project,{type:'assign-instances-to-cutlist',instanceIds:['i'],cutlistId:'second',mode:'copy'});if(!copied.ok)throw Error(copied.message);
    const first=createProjectionPreview(copied.project,1,1,()=> 'part-default');
    const firstApplied=applyReviewed(copied.project,first,1,1);const linked={...copied.project,parts:firstApplied.parts,design:firstApplied.design};
    const second=createProjectionPreview(linked,2,1,()=> 'part-second','second');
    expect(second.rows).toHaveLength(1);expect(second.changes[0].kind).toBe('add');
    const secondApplied=applyReviewed(linked,second,2,1);
    expect(secondApplied.parts.map(p=>[p.id,p.cutlistId])).toEqual([['part-default','default-cutlist'],['part-second','second']]);
    expect(secondApplied.design.partLinks['part-default'].cutlistId).toBe('default-cutlist');
    expect(secondApplied.design.partLinks['part-second'].cutlistId).toBe('second');
    const skipped=applyDesignCommand({...linked,parts:secondApplied.parts,design:secondApplied.design},{type:'assign-instances-to-cutlist',instanceIds:['i'],cutlistId:'second',mode:'skip'});
    if(!skipped.ok)throw Error(skipped.message);
    expect(projectEligibleRows(skipped.project,'default-cutlist')).toHaveLength(1);
    expect(projectEligibleRows(skipped.project,'second')).toHaveLength(1);
    expect(skipped.project.design!.instances[0].projectionCutlistIds).toEqual(['default-cutlist','second']);
    expect(skipped.project.design!.instances[0].projectionExcludedCutlistIds).toBeUndefined();
  });
  it('skip adds unassigned instances but leaves memberships already assigned elsewhere unchanged',()=>{
    const multi={...empty,cutlists:[...empty.cutlists,{id:'second',name:'Second'}]};
    const created=executeDesignCommand(multi,{type:'create-board',id:'new',definitionId:'new-def',name:'New board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const added=applyDesignCommand(created.project,{type:'assign-instances-to-cutlist',instanceIds:['new'],cutlistId:'second',mode:'skip'});if(!added.ok)throw Error(added.message);
    expect(added.project.design!.instances[0].projectionCutlistIds).toEqual(['second']);
    const alreadyAssigned=executeDesignCommand(added.project,{type:'create-board',id:'old',definitionId:'old-def',name:'Existing board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!alreadyAssigned.ok)throw Error(alreadyAssigned.message);
    const includedInFirst=applyDesignCommand(alreadyAssigned.project,{type:'assign-instances-to-cutlist',instanceIds:['old'],cutlistId:'default-cutlist',mode:'copy'});if(!includedInFirst.ok)throw Error(includedInFirst.message);
    const skippedAgain=applyDesignCommand(includedInFirst.project,{type:'assign-instances-to-cutlist',instanceIds:['old'],cutlistId:'second',mode:'skip'});if(!skippedAgain.ok)throw Error(skippedAgain.message);
    expect(skippedAgain.project.design!.instances.find(instance=>instance.id==='old')?.projectionCutlistIds).toEqual(['default-cutlist']);
  });
  it('marks moved source-list links for explicit reconciliation without silently deleting their manual rows',()=>{
    const multi={...empty,cutlists:[...empty.cutlists,{id:'second',name:'Second'}]};
    const created=applyDesignCommand(multi,{type:'create-board',id:'move-me',definitionId:'move-def',name:'Moving board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const preview=createProjectionPreview(created.project,1,1,()=> 'source-part');
    const applied=applyReviewed(created.project,preview,1,1);const linked={...created.project,parts:applied.parts,design:applied.design};
    const moved=applyDesignCommand(linked,{type:'assign-instances-to-cutlist',instanceIds:['move-me'],cutlistId:'second',mode:'move'});if(!moved.ok)throw Error(moved.message);
    expect(moved.project.parts).toHaveLength(1);
    expect(moved.project.design!.partLinks['source-part']).toMatchObject({state:'pending-removal',cutlistId:'default-cutlist',reasons:['cutlist-membership-changed']});
    expect(projectEligibleRows(moved.project,'default-cutlist')).toHaveLength(0);
    expect(projectEligibleRows(moved.project,'second')).toHaveLength(1);
  });
  it('projects scaled eligible instances and excludes detached instances',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const scaled=applyDesignCommand(created.project,{type:'set-instance-transform',instanceId:'i',scalePpm:[2_000_000,1_000_000,1_000_000]});if(!scaled.ok)throw Error(scaled.message);
    expect(projectEligibleRows(scaled.project)[0].fields.length.um).toBe(200);
    const moved=applyDesignCommand(scaled.project,{type:'set-instance-transform',instanceId:'i',pose:{positionUm:[800,200,0],rotation:[0,0,0.7071067811865476,0.7071067811865476]}});if(!moved.ok)throw Error(moved.message);
    expect(projectEligibleRows(moved.project)[0].fields.length.um).toBe(200);
    const detached=applyDesignCommand(scaled.project,{type:'detach-part',partId:'unknown'});expect(detached.ok).toBe(false);
  });
  it('requires explicit dispositions and rejects stale apply intents',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const preview=createProjectionPreview(created.project,4,9,()=> 'part-new');
    expect(preview.changes[0].kind).toBe('add');
    expect(()=>createApplyIntent(created.project,preview,{}, {editSequence:5,localGeneration:9})).toThrow('stale-preview');
    const intent=applyReviewed(created.project,preview,4,9);
    expect(intent.parts[0].id).toBe('part-new'); expect(intent.design.partLinks['part-new'].state).toBe('active');
  });
  it('detects split and merge identities and requires reviewed decisions',()=>{
    let project=empty;
    const created=applyDesignCommand(project,{type:'create-board',id:'i1',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);project=created.project;
    const dup=applyDesignCommand(project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!dup.ok)throw Error(dup.message);project=dup.project;
    const first=createProjectionPreview(project,1,1,()=> 'part-a');const applied=applyReviewed(project,first,1,1);project={...project,parts:applied.parts,design:applied.design};
    const scaled=applyDesignCommand(project,{type:'set-instance-transform',instanceId:'i2',scalePpm:[2_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!scaled.ok)throw Error(scaled.message);project=scaled.project;
    const split=createProjectionPreview(project,2,1,()=> 'part-b');expect(split.changes.some(c=>c.kind==='split')).toBe(true);
    expect(()=>createApplyIntent(project,split,{}, {editSequence:2,localGeneration:1})).toThrow('unresolved-projection-conflict');
    const splitDecisions=Object.fromEntries(split.changes.map(c=>[c.rowKey,{disposition:'apply' as const,fieldChoices:Object.fromEntries(c.conflicts.map(f=>[f,'design' as const]))}]));
    const splitApplied=createApplyIntent(project,split,splitDecisions,{editSequence:2,localGeneration:1});project={...project,parts:splitApplied.parts,design:splitApplied.design};
    const restored=applyDesignCommand(project,{type:'set-instance-transform',instanceId:'i2',scalePpm:[1_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!restored.ok)throw Error(restored.message);project=restored.project;
    const merge=createProjectionPreview(project,3,1,()=> 'part-c');expect(merge.changes.some(c=>c.kind==='merge')).toBe(true);
    const merged=createApplyIntent(project,merge,Object.fromEntries(merge.changes.map(c=>[c.rowKey,{disposition:c.requiresDisposition?'apply' as const:undefined,fieldChoices:Object.fromEntries(c.conflicts.map(f=>[f,'design' as const]))}])),{editSequence:3,localGeneration:1});
    expect(merged.parts).toHaveLength(1);
  });
  it('keeps retained split child part and link when removing sibling, while merge remove still deletes both prior parts',()=>{
    const buildSplitCase=()=>{
      let project=empty;
      const created=applyDesignCommand(project,{type:'create-board',id:'i1',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);project=created.project;
      const dup=applyDesignCommand(project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!dup.ok)throw Error(dup.message);project=dup.project;
      const initial=createProjectionPreview(project,1,1,()=> 'part-a');const applied=applyReviewed(project,initial,1,1);
      project={...project,parts:applied.parts.map(p=>p.id==='part-a'?{...p,notes:'Original notes'}:p),design:applied.design};
      const scaled=applyDesignCommand(project,{type:'set-instance-transform',instanceId:'i2',scalePpm:[2_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!scaled.ok)throw Error(scaled.message);
      const preview=createProjectionPreview(scaled.project,2,1,()=> 'part-b');
      const first=preview.changes.find(c=>c.kind==='split'&&c.partId==='part-a')!;
      const second=preview.changes.find(c=>c.kind==='split'&&!c.partId)!;
      expect(first).toBeDefined();expect(second).toBeDefined();expect(preview.changes).toHaveLength(2);
      return {project:scaled.project,preview,first,second};
    };
    const assertNoIncludedWithoutPart=(result:ReturnType<typeof createApplyIntent>)=>{
      const partIds=new Set(result.parts.map(p=>p.id));
      const linkedInstances=new Set(Object.entries(result.design.partLinks).filter(([id])=>partIds.has(id)).flatMap(([,link])=>(link.current??link.lastApplied.sources).instanceIds));
      for(const instance of result.design.instances){
        if(!instance.projectionExcludedCutlistIds?.includes('default-cutlist'))expect(linkedInstances.has(instance.id)).toBe(true);
      }
    };

    // Apply first + Remove second
    {
      const {project,preview,first,second}=buildSplitCase();
      const result=createApplyIntent(project,preview,{[first.rowKey]:{disposition:'apply'},[second.rowKey]:{disposition:'remove'}},{editSequence:2,localGeneration:1});
      expect(result.parts).toHaveLength(1);
      expect(result.parts[0]).toMatchObject({id:'part-a',notes:'Original notes',length:{um:100},quantity:1});
      expect(result.design.partLinks['part-a']).toMatchObject({state:'active',current:{definitionId:'d',instanceIds:['i1']}});
      expect(result.design.instances.find(i=>i.id==='i1')?.projectionExcludedCutlistIds).toBeUndefined();
      expect(result.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      assertNoIncludedWithoutPart(result);
    }

    // Keep first + Remove second
    {
      const {project,preview,first,second}=buildSplitCase();
      const result=createApplyIntent(project,preview,{[first.rowKey]:{disposition:'keep'},[second.rowKey]:{disposition:'remove'}},{editSequence:2,localGeneration:1});
      expect(result.parts).toHaveLength(1);
      expect(result.parts[0]).toMatchObject({id:'part-a',notes:'Original notes'});
      expect(result.design.partLinks['part-a']).toMatchObject({current:{definitionId:'d',instanceIds:['i1']}});
      expect(result.design.instances.find(i=>i.id==='i1')?.projectionExcludedCutlistIds).toBeUndefined();
      expect(result.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      assertNoIncludedWithoutPart(result);
    }

    // Remove first + Apply second
    {
      const {project,preview,first,second}=buildSplitCase();
      const result=createApplyIntent(project,preview,{[first.rowKey]:{disposition:'remove'},[second.rowKey]:{disposition:'apply'}},{editSequence:2,localGeneration:1});
      expect(result.parts).toHaveLength(1);
      expect(result.parts[0]).toMatchObject({id:'part-b',length:{um:200},quantity:1});
      expect(result.design.partLinks['part-a']).toBeUndefined();
      expect(result.design.partLinks['part-b']).toMatchObject({state:'active',current:{definitionId:'d',instanceIds:['i2']}});
      expect(result.design.instances.find(i=>i.id==='i1')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      expect(result.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toBeUndefined();
      assertNoIncludedWithoutPart(result);
    }

    // Remove first + Keep second
    {
      const {project,preview,first,second}=buildSplitCase();
      const result=createApplyIntent(project,preview,{[first.rowKey]:{disposition:'remove'},[second.rowKey]:{disposition:'keep'}},{editSequence:2,localGeneration:1});
      expect(result.parts).toHaveLength(0);
      expect(result.design.partLinks).toEqual({});
      expect(result.design.instances.find(i=>i.id==='i1')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      expect(result.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      assertNoIncludedWithoutPart(result);
    }

    // Merge Remove still deletes both prior parts
    {
      const {project,preview,first,second}=buildSplitCase();
      const bothApplied=createApplyIntent(project,preview,{[first.rowKey]:{disposition:'apply'},[second.rowKey]:{disposition:'apply'}},{editSequence:2,localGeneration:1});
      const restored=applyDesignCommand({...project,parts:bothApplied.parts,design:bothApplied.design},{type:'set-instance-transform',instanceId:'i2',scalePpm:[1_000_000,1_000_000,1_000_000],reason:'instance-scaled'});if(!restored.ok)throw Error(restored.message);
      const merge=createProjectionPreview(restored.project,3,1,()=> 'part-c');
      const mergeChange=merge.changes.find(c=>c.kind==='merge')!;
      expect(mergeChange.relatedPartIds?.slice().sort()).toEqual(['part-a','part-b']);
      const removed=createApplyIntent(restored.project,merge,{[mergeChange.rowKey]:{disposition:'remove'}},{editSequence:3,localGeneration:1});
      expect(removed.parts).toHaveLength(0);
      expect(removed.design.partLinks).toEqual({});
      expect(removed.design.instances.find(i=>i.id==='i1')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      expect(removed.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      assertNoIncludedWithoutPart(removed);
    }

    // Mixed data: project saved before the fix behaves identically after import
    {
      const {project}=buildSplitCase();
      const reopened=importProject(exportProject(project));
      const preview=createProjectionPreview(reopened,2,1,()=> 'part-b');
      const first=preview.changes.find(c=>c.kind==='split'&&c.partId==='part-a')!;
      const second=preview.changes.find(c=>c.kind==='split'&&!c.partId)!;
      const result=createApplyIntent(reopened,preview,{[first.rowKey]:{disposition:'apply'},[second.rowKey]:{disposition:'remove'}},{editSequence:2,localGeneration:1});
      expect(result.parts).toHaveLength(1);
      expect(result.parts[0]).toMatchObject({id:'part-a',notes:'Original notes'});
      expect(result.design.partLinks['part-a']).toMatchObject({state:'active',current:{definitionId:'d',instanceIds:['i1']}});
      expect(result.design.instances.find(i=>i.id==='i2')?.projectionExcludedCutlistIds).toEqual(['default-cutlist']);
      assertNoIncludedWithoutPart(result);
    }
  });
  it('requires field decisions on a three-way conflict and keeps the manual field on choice',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=> 'part');const first=applyReviewed(created.project,initial,1,1);
    const manual={...first.parts[0],name:'Hand kept'};const project={...created.project,parts:[manual],design:first.design};
    const renamed=applyDesignCommand(project,{type:'rename',target:'definition',id:'d',name:'Design name'});if(!renamed.ok)throw Error(renamed.message);
    const preview=createProjectionPreview(renamed.project,2,1,()=> 'unused');expect(preview.changes[0].conflicts).toContain('name');
    expect(()=>createApplyIntent(renamed.project,preview,{[preview.changes[0].rowKey]:{disposition:'apply'}},{editSequence:2,localGeneration:1})).toThrow('unresolved-projection-conflict');
    const intent=createApplyIntent(renamed.project,preview,{[preview.changes[0].rowKey]:{disposition:'apply',fieldChoices:{name:'manual'}}},{editSequence:2,localGeneration:1});
    expect(intent.parts[0].name).toBe('Hand kept');expect(intent.design.partLinks.part.lastApplied.fields.name).toBe('Design name');
  });
  it('keeps detach exclusion through copy and requires an explicit new preview after include',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const preview=createProjectionPreview(created.project,1,1,()=> 'part');const applied=applyReviewed(created.project,preview,1,1);
    const linked={...created.project,parts:applied.parts,design:applied.design};const detached=applyDesignCommand(linked,{type:'detach-part',partId:'part'});if(!detached.ok)throw Error(detached.message);
    const copy=copyProjectDocument(detached.project,'Copy','2026-01-02T00:00:00.000Z');expect(copy.design!.instances[0].projectionExcludedCutlistIds).toContain('default-cutlist');expect(projectEligibleRows(copy)).toEqual([]);
    const reopened=importProject(exportProject(copy));expect(reopened.design!.instances[0].projectionExcludedCutlistIds).toContain('default-cutlist');expect(projectEligibleRows(reopened)).toEqual([]);
    const included=applyDesignCommand(copy,{type:'include-in-projection',instanceIds:['i']});if(!included.ok)throw Error(included.message);expect(included.project.design!.instances[0].projectionExcludedCutlistIds).toBeUndefined();
    expect(createProjectionPreview(included.project,2,2,()=> 'new-part').changes[0].kind).toBe('add');
  });
  it('keeps shared definitions independent through duplicate, Make Unique and source deletion',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i1',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const duplicate=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!duplicate.ok)throw Error(duplicate.message);
    const unique=applyDesignCommand(duplicate.project,{type:'make-unique',instanceId:'i2',definitionId:'d2'});if(!unique.ok)throw Error(unique.message);
    expect(unique.project.design!.instances.map(i=>i.definitionId)).toEqual(['d','d2']);expect(unique.project.design!.definitions).toHaveLength(2);
    const removed=applyDesignCommand(unique.project,{type:'delete-instance',instanceId:'i1'});expect(removed.ok).toBe(true);
  });
  it('marks manual Part deletion and never silently recreates its generated row',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=> 'part');const applied=applyReviewed(created.project,initial,1,1);const linked={...created.project,parts:applied.parts,design:applied.design};
    const deleted=applyDesignCommand(linked,{type:'delete-part',partId:'part'});if(!deleted.ok)throw Error(deleted.message);expect(deleted.project.design!.partLinks.part.state).toBe('pending-part-deletion');
    const preview=createProjectionPreview(deleted.project,2,2,()=> 'part-new');expect(preview.changes[0].kind).toBe('add');expect(preview.changes[0].requiresDisposition).toBe(true);
    expect(()=>createApplyIntent(deleted.project,preview,{}, {editSequence:2,localGeneration:2})).toThrow('unresolved-projection-conflict');
    const keptOut=createApplyIntent(deleted.project,preview,{[preview.changes[0].rowKey]:{disposition:'remove'}},{editSequence:2,localGeneration:2});expect(keptOut.parts).toHaveLength(0);expect(keptOut.design.instances[0].projectionExcludedCutlistIds).toContain('default-cutlist');
  });
  it('updates current membership and pending reasons when a linked instance becomes unique',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i1',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const duplicated=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!duplicated.ok)throw Error(duplicated.message);
    const initial=createProjectionPreview(duplicated.project,1,1,()=> 'part');const applied=applyReviewed(duplicated.project,initial,1,1);const linked={...duplicated.project,parts:applied.parts,design:applied.design};
    const unique=applyDesignCommand(linked,{type:'make-unique',instanceId:'i2',definitionId:'d2'});if(!unique.ok)throw Error(unique.message);
    expect(unique.project.design!.partLinks.part).toMatchObject({state:'pending-reconcile',reasons:['made-unique'],current:{definitionId:'d',instanceIds:['i1']}});
  });
  it('marks shared geometry edits pending and restores links with undo and redo',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i1',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});if(!created.ok)throw Error(created.message);
    const duplicated=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!duplicated.ok)throw Error(duplicated.message);
    const preview=createProjectionPreview(duplicated.project,1,1,()=> 'part');const applied=applyReviewed(duplicated.project,preview,1,1);const linked={...duplicated.project,parts:applied.parts,design:applied.design};
    const history=createDesignHistory();const edit=commitSessionCommand(history,linked,{type:'set-geometry',definitionId:'d',geometry:linked.design!.definitions[0].geometry});
    expect(edit.project.design!.partLinks.part.state).toBe('pending-reconcile');
    const undo=undoSession(edit.history,edit.project);expect(undo.project.design!.partLinks.part.state).toBe('active');
    expect(redoSession(undo.history,undo.project).project.design!.partLinks.part.state).toBe('pending-reconcile');
  });
  it('uses sheet grain orientation and keeps unlike grain outcomes in separate projection groups',()=>{
    const withSheet={...empty,materials:[...empty.materials,{id:'sheet',name:'Sheet',type:'sheet' as const,stocks:[]}]};
    const created=applyDesignCommand(withSheet,{type:'create-panel',id:'i1',definitionId:'panel',name:'Side',materialId:'sheet',lengthUm:100,widthUm:40,thicknessUm:18,grainAxis:'width'});if(!created.ok)throw Error(created.message);
    const duplicate=applyDesignCommand(created.project,{type:'duplicate-instance',sourceId:'i1',id:'i2'});if(!duplicate.ok)throw Error(duplicate.message);
    const rows=projectEligibleRows(duplicate.project);expect(rows).toHaveLength(1);expect(rows[0].fields).toMatchObject({length:{um:40},width:{um:100},grainLocked:true,quantity:2});
    const unique=applyDesignCommand(duplicate.project,{type:'set-instance-transform',instanceId:'i2',scalePpm:[2_000_000,1_000_000,1_000_000]});if(!unique.ok)throw Error(unique.message);
    expect(projectEligibleRows(unique.project)).toHaveLength(2);
  });
  it('skips unchanged active links after save across 50 parts while preserving mixed changes',()=>{
    let project=empty;
    for(let i=0;i<50;i++){
      const created=applyDesignCommand(project,{type:'create-board',id:`i-${i}`,definitionId:`d-${i}`,name:`Board ${i}`,materialId:'wood',lengthUm:100+i,widthUm:20,thicknessUm:10});
      if(!created.ok)throw Error(created.message);
      project=created.project;
    }
    let nextId=0;
    const initial=createProjectionPreview(project,1,1,()=>`part-${nextId++}`);
    expect(initial.changes).toHaveLength(50);
    const applied=applyReviewed(project,initial,1,1);
    const saved={...project,parts:applied.parts,design:applied.design};
    const repeated=createProjectionPreview(saved,2,1,()=>`unused-${nextId++}`);
    expect(repeated.rows).toHaveLength(50);
    expect(repeated.changes).toEqual([]);
    expect(repeated.reservedIds).toEqual({});

    const edited=applyDesignCommand(saved,{type:'rename',target:'definition',id:'d-0',name:'Board 0 updated'});
    if(!edited.ok)throw Error(edited.message);
    const mixed=createProjectionPreview(edited.project,3,1,()=>`unused-${nextId++}`);
    expect(mixed.rows).toHaveLength(50);
    expect(mixed.changes).toHaveLength(1);
    expect(mixed.changes[0]).toMatchObject({kind:'update',partId:'part-0',changedFields:['name']});
  });
  it('does not skip links with pending state, undefined cutlistId, differing lastApplied, or structural changes',()=>{
    const created=applyDesignCommand(empty,{type:'create-board',id:'i',definitionId:'d',name:'Board',materialId:'wood',lengthUm:100,widthUm:20,thicknessUm:10});
    if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=>'part-1');
    const applied=applyReviewed(created.project,initial,1,1);
    const linked:Project={...created.project,parts:applied.parts,design:applied.design};

    // Undefined cutlistId (legacy link repair)
    const withoutCutlistId={...linked.design!.partLinks['part-1']};
    delete withoutCutlistId.cutlistId;
    const legacyProject:Project={...linked,design:{...linked.design!,partLinks:{'part-1':withoutCutlistId}}};
    expect(createProjectionPreview(legacyProject,2,1,()=>'unused').changes).toHaveLength(1);

    // Pending state (pending-reconcile and pending-removal)
    const pendingReconcile=applyDesignCommand(linked,{type:'set-geometry',definitionId:'d',geometry:linked.design!.definitions[0].geometry});
    if(!pendingReconcile.ok)throw Error(pendingReconcile.message);
    expect(createProjectionPreview(pendingReconcile.project,2,1,()=>'unused').changes).toHaveLength(1);
    const pendingRemoval:Project={...linked,design:{...linked.design!,instances:[],partLinks:{'part-1':{state:'pending-removal',cutlistId:'default-cutlist',reasons:['source-deleted'],lastApplied:linked.design!.partLinks['part-1'].lastApplied}}}};
    expect(createProjectionPreview(pendingRemoval,2,1,()=>'unused').changes[0]).toMatchObject({kind:'remove',partId:'part-1',requiresDisposition:true});

    // Differing lastApplied.fields even when part matches row.fields
    const staleLastApplied:Project={...linked,design:{...linked.design!,partLinks:{'part-1':{...linked.design!.partLinks['part-1'],lastApplied:{...linked.design!.partLinks['part-1'].lastApplied,fields:{...linked.design!.partLinks['part-1'].lastApplied.fields,name:'Old name'}}}}}};
    expect(createProjectionPreview(staleLastApplied,2,1,()=>'unused').changes).toHaveLength(1);

    // Differing lastApplied.sources even when current and row.sources match
    const dup=applyDesignCommand(linked,{type:'duplicate-instance',sourceId:'i',id:'i2'});
    if(!dup.ok)throw Error(dup.message);
    const staleSources:Project={...dup.project,parts:dup.project.parts.map(p=>({...p,quantity:2})),design:{...dup.project.design!,partLinks:{'part-1':{state:'active',cutlistId:'default-cutlist',current:{definitionId:'d',instanceIds:['i','i2']},lastApplied:{sources:{definitionId:'d',instanceIds:['i']},fields:{...linked.design!.partLinks['part-1'].lastApplied.fields,quantity:2}}}}}};
    expect(createProjectionPreview(staleSources,2,1,()=>'unused').changes).toHaveLength(1);
  });
  it('exposes manualFields for manual-only edits, keeps add/remove empty, preserves manual values on choice, and defaults to design',()=>{
    const withSheet={...empty,materials:[...empty.materials,{id:'sheet',name:'Sheet',type:'sheet' as const,stocks:[]}]};
    const created=applyDesignCommand(withSheet,{type:'create-panel',id:'i',definitionId:'d',name:'Panel',materialId:'sheet',lengthUm:1000,widthUm:800,thicknessUm:18,grainAxis:'length'});if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=>'part');
    expect(initial.changes[0].manualFields).toEqual([]);
    const applied=applyReviewed(created.project,initial,1,1);

    // Manual 750 / snapshot 800 / model 800 with design rename
    const manualPart={...applied.parts[0],width:{um:750}};
    const renamed=applyDesignCommand({...created.project,parts:[manualPart],design:applied.design},{type:'rename',target:'definition',id:'d',name:'Renamed panel'});if(!renamed.ok)throw Error(renamed.message);
    const preview=createProjectionPreview(renamed.project,2,1,()=>'unused');
    expect(preview.changes).toHaveLength(1);
    const change=preview.changes[0];
    expect(change.manualFields).toEqual(['width']);
    expect(change.conflicts).toEqual([]);
    expect(change.changedFields).toEqual(['name','width']);

    // Mixed old data: re-imported project without manualFields stored produces identical preview
    const reopened=importProject(exportProject(renamed.project));
    const reopenedPreview=createProjectionPreview(reopened,2,1,()=>'unused');
    expect(reopenedPreview.changes[0].manualFields).toEqual(['width']);
    expect(reopenedPreview.changes[0].conflicts).toEqual([]);

    // Choice 'manual' retains manual width while applying rename and recording design value in lastApplied
    const keptManual=createApplyIntent(renamed.project,preview,{[change.rowKey]:{disposition:'apply',fieldChoices:{width:'manual'}}},{editSequence:2,localGeneration:1});
    expect(keptManual.parts[0]).toMatchObject({name:'Renamed panel',width:{um:750}});
    expect(keptManual.design.partLinks.part.lastApplied.fields).toMatchObject({name:'Renamed panel',width:{um:800}});

    // Absent field choice defaults to design value and does not throw
    const defaulted=applyReviewed(renamed.project,preview,2,1);
    expect(defaulted.parts[0]).toMatchObject({name:'Renamed panel',width:{um:800}});
    expect(defaulted.design.partLinks.part.lastApplied.fields).toMatchObject({name:'Renamed panel',width:{um:800}});

    // Remove rows have empty manualFields
    const deleted=applyDesignCommand(renamed.project,{type:'delete-instance',instanceId:'i'});if(!deleted.ok)throw Error(deleted.message);
    const removalPreview=createProjectionPreview(deleted.project,3,1,()=>'unused');
    expect(removalPreview.changes[0]).toMatchObject({kind:'remove',manualFields:[],conflicts:[]});
  });
  it('treats manualFields as a superset of conflicts for both-changed and part === row !== lastApplied',()=>{
    const withSheet={...empty,materials:[...empty.materials,{id:'sheet',name:'Sheet',type:'sheet' as const,stocks:[]}]};
    const created=applyDesignCommand(withSheet,{type:'create-panel',id:'i',definitionId:'d',name:'Panel',materialId:'sheet',lengthUm:1000,widthUm:800,thicknessUm:18,grainAxis:'length'});if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=>'part');
    const applied=applyReviewed(created.project,initial,1,1);

    // Both-changed: manual 750, snapshot 800, model 900
    const manualEdited={...created.project,parts:[{...applied.parts[0],width:{um:750}}],design:applied.design};
    const resized=applyDesignCommand(manualEdited,{type:'set-primitive-dimensions',definitionId:'d',lengthUm:1000,widthUm:900,thicknessUm:18});if(!resized.ok)throw Error(resized.message);
    const conflictPreview=createProjectionPreview(resized.project,2,1,()=>'unused');
    expect(conflictPreview.changes[0].conflicts).toContain('width');
    expect(conflictPreview.changes[0].manualFields).toContain('width');
    expect(()=>createApplyIntent(resized.project,conflictPreview,{[conflictPreview.changes[0].rowKey]:{disposition:'apply'}},{editSequence:2,localGeneration:1})).toThrow('unresolved-projection-conflict');

    // part === row !== lastApplied: manual 900, snapshot 800, model 900
    const matchedBoth={...resized.project,parts:[{...applied.parts[0],width:{um:900}}]};
    const matchedPreview=createProjectionPreview(matchedBoth,3,1,()=>'unused');
    expect(matchedPreview.changes[0].conflicts).toContain('width');
    expect(matchedPreview.changes[0].manualFields).toContain('width');
  });
  it('accepts grainLocked undefined on part when keeping manual through normalizeProjectDocument',()=>{
    const withSheet={...empty,materials:[...empty.materials,{id:'sheet',name:'Sheet',type:'sheet' as const,stocks:[]}]};
    const created=applyDesignCommand(withSheet,{type:'create-panel',id:'i',definitionId:'d',name:'Panel',materialId:'sheet',lengthUm:1000,widthUm:800,thicknessUm:18,grainAxis:'length'});if(!created.ok)throw Error(created.message);
    const initial=createProjectionPreview(created.project,1,1,()=>'part');
    const applied=applyReviewed(created.project,initial,1,1);
    const clearedGrain={...applied.parts[0],grainLocked:undefined};
    const manualCleared={...created.project,parts:[clearedGrain],design:applied.design};
    const preview=createProjectionPreview(manualCleared,2,1,()=>'unused');
    expect(preview.changes[0].manualFields).toContain('grainLocked');
    const intent=createApplyIntent(manualCleared,preview,{[preview.changes[0].rowKey]:{disposition:'apply',fieldChoices:{grainLocked:'manual'}}},{editSequence:2,localGeneration:1});
    expect(intent.parts[0].grainLocked).toBeUndefined();
    expect(intent.design.partLinks.part.lastApplied.fields.grainLocked).toBe(true);
    const normalized=normalizeProjectDocument({...manualCleared,parts:intent.parts,design:intent.design});
    expect(normalized.parts[0].grainLocked).toBeUndefined();

    // Omitted grainLocked on existing part with 'manual' must not synthesize an undefined property
    const omittedPart={...applied.parts[0]};
    delete omittedPart.grainLocked;
    const manualOmitted={...created.project,parts:[omittedPart],design:applied.design};
    const omittedPreview=createProjectionPreview(manualOmitted,3,1,()=>'unused');
    const omittedIntent=createApplyIntent(manualOmitted,omittedPreview,{[omittedPreview.changes[0].rowKey]:{disposition:'apply',fieldChoices:{grainLocked:'manual'}}},{editSequence:3,localGeneration:1});
    expect(Object.prototype.hasOwnProperty.call(omittedIntent.parts[0],'grainLocked')).toBe(false);
  });
});
