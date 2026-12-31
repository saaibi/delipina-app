import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { alphaAction, bundle } from './decisions.mjs';
import { request, report, required } from './stores.mjs';

export function countryScope(value) {
  if(!value || !Array.isArray(value.countries) || !value.countries.length) throw Error('No se pudo verificar la disponibilidad geográfica de Alpha');
  return JSON.stringify({countries:[...new Set(value.countries.map(c=>c.countryCode))].sort(),restOfWorld:!!value.restOfWorld,syncWithProduction:!!value.syncWithProduction});
}

export async function publishAlpha({code, version, file, token, notes, send = request, allowedCountries = ['CO','VE']}) {
  if (!Number.isSafeInteger(code) || code <= 26) throw Error('Código Android inválido');
  const root = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${bundle}/edits`;
  const api = (path, method, body) => send(path, method, body, {Authorization: 'Bearer ' + token});
  const {id} = await api(root, 'POST', {});
  const edit = root + '/' + id;
  let committed = false;
  try {
    const action = alphaAction(await api(edit + '/tracks/alpha'), code);
    if (action !== 'publish') return report('Google Play Alpha: ' + action + ' (' + code + ')');
    const countries=countryScope(await api(edit + '/countryAvailability/alpha'));
    if(countries!==countryScope({countries:allowedCountries.map(countryCode=>({countryCode})),restOfWorld:false,syncWithProduction:false})) throw Error('Los países de Alpha no coinciden con los autorizados; revisa Play Console antes de publicar');
    const existing = await api(edit + '/bundles');
    if (!existing.bundles?.some(b => Number(b.versionCode) === code)) {
      const upload = edit.replace('/androidpublisher/v3/', '/upload/androidpublisher/v3/') + '/bundles?uploadType=media';
      const result = await send(upload, 'POST', readFileSync(file), {Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream'});
      if (Number(result.versionCode) !== code) throw Error('Código de bundle inesperado');
    }
    await api(edit + '/tracks/alpha', 'PATCH', {releases:[{name:version+' - Pruebas Delipiña',versionCodes:[String(code)],status:'completed',releaseNotes:[{language:'es-419',text:notes}]}]});
    if(countryScope(await api(edit + '/countryAvailability/alpha'))!==countries) throw Error('Google intentó cambiar los países de Alpha; se descartó la edición sin publicar');
    await api(edit + ':validate', 'POST');
    await api(edit + ':commit', 'POST');
    committed = true;
    report('Google Play: ' + version + ' (' + code + ') enviada únicamente a Alpha. Su disponibilidad depende de la revisión de Google.');
  } finally {
    if (!committed) await api(edit, 'DELETE').catch(() => {});
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await publishAlpha({code:Number(required('BUILD_CODE')),version:required('VERSION'),file:required('AAB_PATH'),token:required('PLAY_TOKEN'),notes:required('RELEASE_NOTES'),allowedCountries:(process.env.ALPHA_COUNTRIES||'CO,VE').split(',').map(c=>c.trim()).filter(Boolean)});
}
