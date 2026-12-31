import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { alphaAction, bundle } from './decisions.mjs';
import { request, report, required } from './stores.mjs';

export async function publishAlpha({code, version, file, token, notes, send = request}) {
  if (!Number.isSafeInteger(code) || code <= 26) throw Error('Código Android inválido');
  const root = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${bundle}/edits`;
  const api = (path, method, body) => send(path, method, body, {Authorization: 'Bearer ' + token});
  const {id} = await api(root, 'POST', {});
  const edit = root + '/' + id;
  let committed = false;
  try {
    const action = alphaAction(await api(edit + '/tracks/alpha'), code);
    if (action !== 'publish') return report('Google Play Alpha: ' + action + ' (' + code + ')');
    const existing = await api(edit + '/bundles');
    if (!existing.bundles?.some(b => Number(b.versionCode) === code)) {
      const upload = edit.replace('/androidpublisher/v3/', '/upload/androidpublisher/v3/') + '/bundles?uploadType=media';
      const result = await send(upload, 'POST', readFileSync(file), {Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream'});
      if (Number(result.versionCode) !== code) throw Error('Código de bundle inesperado');
    }
    await api(edit + '/tracks/alpha', 'PUT', {track:'alpha', releases:[{name:version+' - Pruebas Delipiña',versionCodes:[String(code)],status:'completed',releaseNotes:[{language:'es-419',text:notes}]}]});
    await api(edit + ':validate', 'POST');
    await api(edit + ':commit', 'POST');
    committed = true;
    report('Google Play: ' + version + ' (' + code + ') enviada únicamente a Alpha. Su disponibilidad depende de la revisión de Google.');
  } finally {
    if (!committed) await api(edit, 'DELETE').catch(() => {});
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await publishAlpha({code:Number(required('BUILD_CODE')),version:required('VERSION'),file:required('AAB_PATH'),token:required('PLAY_TOKEN'),notes:required('RELEASE_NOTES')});
}
