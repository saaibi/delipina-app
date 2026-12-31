import {pathToFileURL} from 'node:url';
import {apple,request,report,required,ref,bundle} from './stores.mjs';
import {countryScope} from './play.mjs';

export function productionGate({enabled,confirmation,version,code}) {
  if(enabled!=='true'||confirmation!=='PUBLICAR DELIPINA') throw Error('Producción no está autorizada ni habilitada');
  if(!/^\d+\.\d+\.\d+$/.test(version)||!Number.isSafeInteger(code)||code<=26) throw Error('Versión de producción inválida');
}

export async function promoteAndroid({code,version,token,notes,send=request}) {
  const root=`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${bundle}/edits`;
  const api=(path,method,data)=>send(path,method,data,{Authorization:'Bearer '+token});
  const {id}=await api(root,'POST',{});const edit=root+'/'+id;let committed=false;
  try {
    const alpha=await api(edit+'/tracks/alpha');
    if(!alpha.releases?.some(r=>r.status==='completed'&&r.versionCodes?.includes(String(code)))) throw Error('La compilación debe estar publicada antes en Alpha');
    const current=await api(edit+'/tracks/production');
    if(current.releases?.some(r=>r.versionCodes?.some(v=>Number(v)>=code))) throw Error('Producción ya tiene esta compilación o una posterior');
    if(current.releases?.some(r=>r.status!=='completed')) throw Error('Hay una entrega de producción pendiente; se conserva');
    const countries=countryScope(await api(edit+'/countryAvailability/production'));
    await api(edit+'/tracks/production','PATCH',{releases:[{name:version,versionCodes:[String(code)],status:'completed',releaseNotes:[{language:'es-419',text:notes}]}]});
    if(countryScope(await api(edit+'/countryAvailability/production'))!==countries) throw Error('Google intentó cambiar los países de producción; se descartó la edición');
    await api(edit+':validate','POST');await api(edit+':commit','POST');committed=true;
    report('Delipiña '+version+' enviada a producción de Google Play. Google puede requerir revisión.');
  } finally {if(!committed) await api(edit,'DELETE').catch(()=>{});}
}

export async function submitApple({code,version,api=apple}) {
  const [app]=await api('apps?filter[bundleId]='+bundle);
  if(app?.id!=='6851427403') throw Error('La credencial no corresponde a Delipiña');
  const [build]=await api('builds?filter[app]='+app.id+'&filter[version]='+code+'&filter[preReleaseVersion.version]='+version);
  if(build?.attributes.processingState!=='VALID'||build.attributes.usesNonExemptEncryption!==false) throw Error('Falta una compilación válida con cifrado resuelto en TestFlight');
  const versions=await api('apps/'+app.id+'/appStoreVersions?filter[platform]=IOS&limit=200');
  const current=versions.find(v=>v.attributes.versionString===version);
  if(!current) throw Error('Prepara primero la ficha '+version+' y sus capturas en App Store Connect');
  if(!['PREPARE_FOR_SUBMISSION','DEVELOPER_REJECTED','REJECTED'].includes(current.attributes.appStoreState)) throw Error('La ficha ya está enviada o no se puede editar');
  if(versions.some(v=>v.id!==current.id&&['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_DEVELOPER_RELEASE','PROCESSING_FOR_DISTRIBUTION'].includes(v.attributes.appStoreState))) throw Error('Hay otra versión en revisión o pendiente de publicación');
  const locales=await api('appStoreVersions/'+current.id+'/appStoreVersionLocalizations');
  if(!locales.length||locales.some(l=>!l.attributes.description||!l.attributes.supportUrl)) throw Error('La ficha de la tienda está incompleta');
  const linked=await api('appStoreVersions/'+current.id+'/build');
  if(linked&&linked.id!==build.id) throw Error('La ficha tiene otra compilación asociada; se conserva');
  const reviews=await api('apps/'+app.id+'/reviewSubmissions?filter[platform]=IOS');
  let draft=reviews.find(r=>r.attributes.state==='READY_FOR_REVIEW');
  let items=draft?await api('reviewSubmissions/'+draft.id+'/items?include=appStoreVersion'):[];
  if(items.some(item=>item.relationships?.appStoreVersion?.data?.id!==current.id)) throw Error('Hay un envío con otros elementos; se conserva');
  if(!linked) await api('appStoreVersions/'+current.id+'/relationships/build','PATCH',{type:'builds',id:build.id});
  // Incluso después de la revisión se conserva un último paso manual en Apple.
  await api('appStoreVersions/'+current.id,'PATCH',{type:'appStoreVersions',id:current.id,attributes:{releaseType:'MANUAL'}});
  if(!draft) draft=await api('reviewSubmissions','POST',{type:'reviewSubmissions',attributes:{platform:'IOS'},relationships:{app:ref('apps',app.id)}});
  if(!items.length) await api('reviewSubmissionItems','POST',{type:'reviewSubmissionItems',relationships:{reviewSubmission:ref('reviewSubmissions',draft.id),appStoreVersion:ref('appStoreVersions',current.id)}});
  await api('reviewSubmissions/'+draft.id,'PATCH',{type:'reviewSubmissions',id:draft.id,attributes:{submitted:true}});
  report('Delipiña '+version+' enviada a revisión de Apple; publicación final manual tras su aprobación.');
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href) {
  const version=required('VERSION'),code=Number(required('BUILD_CODE'));
  productionGate({enabled:process.env.PRODUCTION_ENABLED,confirmation:process.env.CONFIRMATION,version,code});
  if(required('PLATFORM')==='android') await promoteAndroid({version,code,token:required('PLAY_TOKEN'),notes:required('RELEASE_NOTES')});
  else if(process.env.PLATFORM==='ios') await submitApple({version,code});
  else throw Error('Plataforma inválida');
}
