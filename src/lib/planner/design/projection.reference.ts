import type { Part, Project } from '../model';
import type { ProjectionPreview, ProjectionRow, RowChange, FieldName } from './projection';
import type { Sources } from './schema';
import { projectEligibleRows } from './projection';

const fields: FieldName[]=['name','materialId','length','width','crossSection','grainLocked','quantity'];
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const aRecord = a as Record<string, unknown>, bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord).filter(k => aRecord[k] !== undefined), bKeys = Object.keys(bRecord).filter(k => bRecord[k] !== undefined);
  return aKeys.length === bKeys.length && aKeys.every(k => Object.prototype.hasOwnProperty.call(bRecord, k) && bRecord[k] !== undefined && deepEqual(aRecord[k], bRecord[k]));
}
const eq=deepEqual;
const srcKey=(s:Sources)=>`${s.definitionId}:${[...s.instanceIds].sort().join(',')}`;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function valueFor(part:Part|undefined,key:FieldName):unknown { return part?.[key]; }

// Frozen post-group-1 semantics: rows come from projectEligibleRows; tracked links are
// id-sorted, active links use current sources, other states fall back to current or
// lastApplied, and pending deletion links affect sibling/removal handling but cannot
// be exact matches or row candidates. Splits choose the first sorted sibling; merges
// retain related links in id order. Unchanged active exact links are omitted.
export function referenceCreateProjectionPreview(project:Project,editSequence:number,localGeneration:number,reserveId:(row:ProjectionRow)=>string,cutlistId=project.cutlists?.[0]?.id??'default-cutlist'):ProjectionPreview {
  const rows=projectEligibleRows(project,cutlistId), links=project.design?.partLinks??{}, parts=new Map(project.parts.filter(p=>p.cutlistId===cutlistId).map(p=>[p.id,p]));
  const tracked=Object.entries(links).filter(([id,link])=>(link.cutlistId??project.parts.find(p=>p.id===id)?.cutlistId??project.cutlists?.[0]?.id??'default-cutlist')===cutlistId).map(([id,link])=>[id,link,link.state==='active'?link.current:link.current??link.lastApplied.sources] as const).sort(([a],[b])=>cmp(a,b));
  const linkedRows=new Map(tracked.map(([id,,sources])=>[id,rows.flatMap((row,index)=>row.sources.definitionId===sources.definitionId&&row.sources.instanceIds.some(v=>sources.instanceIds.includes(v))?[index]:[])]));
  const rowLinks=new Map(rows.map((row,index)=>[index,tracked.filter(([,link,sources])=>link.state!=='pending-part-deletion'&&row.sources.definitionId===sources.definitionId&&row.sources.instanceIds.some(v=>sources.instanceIds.includes(v))).map(([id])=>id)]));
  const changes:RowChange[]=[], reservedIds:Record<string,string>={}, reused=new Set<string>();
  rows.forEach((row,index)=>{
    const exact=tracked.find(([id,link,sources])=>!reused.has(id)&&link.state!=='pending-part-deletion'&&srcKey(sources)===srcKey(row.sources));
    const candidates=rowLinks.get(index)??[];
    const splitFrom=candidates.filter(id=>(linkedRows.get(id)?.length??0)>1), merging=candidates.length>1;
    const related=merging?candidates:[...new Set([...candidates,...splitFrom])];
    let partId=exact?.[0]; if(partId)reused.add(partId);
    else if(related.length){const primary=related.slice().sort(cmp)[0];const siblings=(linkedRows.get(primary)??[]).map(i=>rows[i].key).sort(cmp);if((siblings.length<=1||siblings[0]===row.key)&&!reused.has(primary)){partId=primary;reused.add(primary);}}
    const deletedIds=tracked.filter(([,link,sources])=>link.state==='pending-part-deletion'&&srcKey(sources)===srcKey(row.sources)).map(([id])=>id);
    deletedIds.forEach(id=>reused.add(id));
    const kind:RowChange['kind']=merging?'merge':splitFrom.length?'split':exact||related.length?'update':'add';
    if(!partId&&!related.length)partId=undefined;
    if(partId){const linked=tracked.find(([id])=>id===partId)?.[1],part=parts.get(partId);const changedFields=fields.filter(f=>!eq(valueFor(part,f),valueFor(row.fields as Part,f)));const rowSrc=srcKey(row.sources);const unchangedExact=Boolean(exact)&&linked?.state==='active'&&linked.cutlistId!==undefined&&srcKey(linked.current)===rowSrc&&srcKey(linked.lastApplied.sources)===rowSrc&&fields.every(f=>eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f)))&&Boolean(part)&&changedFields.length===0&&!related.some(id=>id!==partId)&&deletedIds.length===0&&kind==='update';if(unchangedExact)return;const conflicts=linked?fields.filter(f=>!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(part,f))&&!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f))):[];const manualFields=linked?fields.filter(f=>!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(part,f))&&(!eq(valueFor(part,f),valueFor(row.fields as Part,f))||!eq(valueFor(linked.lastApplied.fields as Part,f),valueFor(row.fields as Part,f)))):[];changes.push({kind,rowKey:row.key,partId,...(related.length?{relatedPartIds:related}:{}),sources:row.sources,fields:row.fields,changedFields,conflicts,manualFields,requiresDisposition:true});
    }else{const fresh=reserveId(row);reservedIds[row.key]=fresh;changes.push({kind,rowKey:row.key,...(related.length||deletedIds.length?{relatedPartIds:[...new Set([...related,...deletedIds])]}:{}),sources:row.sources,fields:row.fields,conflicts:[],manualFields:[],changedFields:fields,requiresDisposition:true});}
  });
  const mergedAway=new Set(changes.filter(change=>change.kind==='merge').flatMap(change=>(change.relatedPartIds??[]).filter(id=>id!==change.partId)));
  for(const [id,,sources] of tracked)if(!reused.has(id)&&!mergedAway.has(id))changes.push({kind:'remove',rowKey:`removed:${id}`,partId:id,sources,conflicts:[],manualFields:[],changedFields:[],requiresDisposition:true});
  return {cutlistId,editSequence,localGeneration,rows,changes,reservedIds};
}
