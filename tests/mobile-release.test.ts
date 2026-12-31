import {test} from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore Release helpers run directly in Node on the hosted runners.
import {releaseVersion, alphaAction} from '../scripts/release/decisions.mjs';
// @ts-ignore
import {publishAlpha,countryScope} from '../scripts/release/play.mjs';
// @ts-ignore
import {distribute} from '../scripts/release/apple.mjs';
// @ts-ignore
import {productionGate,promoteAndroid,submitApple} from '../scripts/release/production.mjs';

test('Producción exige habilitación y confirmación literal independientes de pruebas',()=>{
  const input={enabled:'false',confirmation:'PUBLICAR DELIPINA',version:'1.0.25',code:27};
  assert.throws(()=>productionGate(input));
  assert.throws(()=>productionGate({...input,enabled:'true',confirmation:'yes'}));
  assert.throws(()=>productionGate({...input,enabled:'true',code:NaN}));
  assert.doesNotThrow(()=>productionGate({...input,enabled:'true'}));
});

test('Producción Android rechaza compilaciones que no estén antes en Alpha',async()=>{
  const changes:string[]=[];
  const send=async(url:string,method?:string)=>{
    if(method==='PUT') changes.push(url);
    if(url.endsWith('/edits')) return {id:'edit'};
    return {releases:[]};
  };
  await assert.rejects(promoteAndroid({code:27,version:'1.0.25',token:'test',notes:'',send}),/Alpha/);
  assert.deepEqual(changes,[]);
});

test('La promoción futura a producción también conserva la disponibilidad de países',async()=>{
  const changes:string[]=[];let reads=0;
  const send=async(url:string,method?:string)=>{
    changes.push(method+' '+url);
    if(url.endsWith('/edits')) return {id:'edit'};
    if(url.endsWith('/tracks/alpha')) return {releases:[{status:'completed',versionCodes:['27']}]};
    if(url.endsWith('/tracks/production')) return {releases:[]};
    if(url.endsWith('/countryAvailability/production')) return {countries:[{countryCode:++reads===1?'CO':'US'}]};
    return {};
  };
  await assert.rejects(promoteAndroid({code:27,version:'1.0.25',token:'test',notes:'',send}),/países/);
  assert.ok(changes.some(c=>c.startsWith('PATCH')));
  assert.ok(!changes.some(c=>c.endsWith(':commit')));
});

test('Producción Apple exige una ficha preparada y no crea otra a ciegas',async()=>{
  let mutations=0;
  const api=async(path:string,method?:string)=>{
    if(method) mutations++;
    if(path.startsWith('apps?')) return [{id:'6851427403'}];
    if(path.startsWith('builds?')) return [{id:'build',attributes:{processingState:'VALID',usesNonExemptEncryption:false}}];
    return [];
  };
  await assert.rejects(submitApple({code:27,version:'1.0.25',api}),/ficha/);
  assert.equal(mutations,0);
});

test('Las versiones son estables al reintentar y superan la última entrega manual', () => {
  assert.deepEqual(releaseVersion(1), {version:'1.0.25',code:27});
  assert.deepEqual(releaseVersion(1), releaseVersion(1));
  for(const n of [0,-1,1.1,NaN,9001]) assert.throws(()=>releaseVersion(n));
});

test('Alpha conserva borradores y nunca acepta un track de producción', () => {
  assert.throws(()=>alphaAction({track:'production'},27));
  assert.throws(()=>alphaAction({track:'alpha',releases:[{status:'draft',versionCodes:['26']}]},27));
  assert.equal(alphaAction({track:'alpha',releases:[{status:'completed',versionCodes:['27']}]},27),'done');
  assert.equal(alphaAction({track:'alpha',releases:[{status:'completed',versionCodes:['28']}]},27),'newer');
});

test('Alpha respeta los países ampliados por el usuario y reutiliza el bundle existente', async () => {
  const calls: Array<{url:string,method:string|undefined,body:any}>=[];
  const send=async(url:string,method?:string,body?:any)=>{
    calls.push({url,method,body});
    if(url.endsWith('/edits')) return {id:'edit'};
    if(url.endsWith('/tracks/alpha')&&!method) return {track:'alpha',releases:[]};
    if(url.endsWith('/countryAvailability/alpha')) return {countries:[{countryCode:'CO'},{countryCode:'VE'},{countryCode:'EC'}],restOfWorld:true,syncWithProduction:true};
    if(url.endsWith('/bundles')) return {bundles:[{versionCode:27}]};
    return {};
  };
  await publishAlpha({code:27,version:'1.0.25',file:'/not-needed',token:'test',notes:'Pruebas',send});
  const change=calls.find(c=>c.method==='PATCH');
  assert.ok(change?.url.endsWith('/tracks/alpha'));
  assert.deepEqual(change?.body.releases[0].versionCodes,['27']);
  assert.equal(change?.body.releases[0].countryTargeting,undefined);
  assert.equal(calls.filter(c=>c.url.endsWith('/countryAvailability/alpha')).length,2);
  assert.ok(calls.some(c=>c.url.endsWith(':validate')));
  assert.ok(calls.some(c=>c.url.endsWith(':commit')));
  assert.ok(calls.every(c=>!c.url.includes('/production')&&!c.url.includes('/tracks/internal')));
});

test('Los países de Alpha no se amplían ni se sincronizan con producción al subir una versión',async()=>{
  assert.equal(countryScope({countries:[{countryCode:'VE'},{countryCode:'CO'}]}),countryScope({countries:[{countryCode:'CO'},{countryCode:'VE'}],restOfWorld:false,syncWithProduction:false}));
  let reads=0;const calls:string[]=[];
  const send=async(url:string,method?:string)=>{
    calls.push(method+' '+url);
    if(url.endsWith('/edits')) return {id:'edit'};
    if(url.endsWith('/tracks/alpha')&&!method) return {track:'alpha',releases:[]};
    if(url.endsWith('/bundles')) return {bundles:[{versionCode:27}]};
    if(url.endsWith('/countryAvailability/alpha')) return {countries:[{countryCode:'CO'},{countryCode:++reads===1?'VE':'US'}]};
    return {};
  };
  await assert.rejects(publishAlpha({code:27,version:'1.0.25',file:'',token:'test',notes:'',send}),/países/);
  assert.ok(!calls.some(c=>c.endsWith(':commit')));
  assert.ok(calls.some(c=>c.startsWith('DELETE')));
});

test('Reintentar una entrega Android completada no vuelve a publicar', async()=>{
  const calls:string[]=[];
  const send=async(url:string,method?:string)=>{
    calls.push(method+' '+url);
    if(url.endsWith('/edits')) return {id:'edit'};
    if(url.endsWith('/tracks/alpha')) return {track:'alpha',releases:[{status:'completed',versionCodes:['27']}]};
    return {};
  };
  await publishAlpha({code:27,version:'1.0.25',file:'',token:'test',notes:'',send});
  assert.ok(!calls.some(c=>c.startsWith('PUT')||c.endsWith(':commit')));
  assert.ok(calls.some(c=>c.startsWith('DELETE')));
});

test('Apple distribuye una compilación válida solo al grupo interno de Delipiña', async()=>{
  const changes:any[]=[];
  const api=async(path:string,method?:string,body?:any)=>{
    if(method) {changes.push({path,method,body});return {};}
    if(path.startsWith('apps?')) return [{id:'6851427403'}];
    if(path.startsWith('builds?')) return [{id:'build',attributes:{processingState:'VALID',usesNonExemptEncryption:false}}];
    if(path.endsWith('/betaGroups')) return [{id:'group',attributes:{isInternalGroup:true,name:'Pruebas Delipiña',hasAccessToAllBuilds:false}}];
    if(path.includes('/relationships/builds')) return [];
    throw Error('Unexpected '+path);
  };
  await distribute({version:'1.0.25',code:27,api,pause:async()=>{}});
  assert.deepEqual(changes,[{path:'betaGroups/group/relationships/builds',method:'POST',body:[{type:'builds',id:'build'}]}]);
});

test('Apple no distribuye una compilación con cifrado pendiente ni una app diferente', async()=>{
  let mutations=0;
  const api=async(path:string,method?:string)=>{
    if(method) mutations++;
    if(path.startsWith('apps?')) return [{id:'6851427403'}];
    if(path.startsWith('builds?')) return [{id:'build',attributes:{processingState:'VALID',usesNonExemptEncryption:null}}];
    return null;
  };
  await assert.rejects(distribute({version:'1.0.25',code:27,api,pause:async()=>{}}),/cifrado/);
  assert.equal(mutations,0);
  await assert.rejects(distribute({version:'1.0.25',code:27,api:async()=>[{id:'other'}]}),/Delipiña/);
});

test('El procesamiento pendiente de Apple termina con un error que permite reintentar',async()=>{
  const api=async(path:string)=>path.startsWith('apps?')?[{id:'6851427403'}]:[];
  let waits=0;
  await assert.rejects(distribute({version:'1.0.25',code:27,api,pause:async()=>{waits++},attempts:2}),/Reintenta este mismo run/);
  assert.equal(waits,2);
});
