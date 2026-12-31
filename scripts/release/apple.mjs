import { apple, report, required, wait } from './stores.mjs';
import { pathToFileURL } from 'node:url';
import { bundle } from './decisions.mjs';
export async function distribute({version, code, api = apple, pause = wait, attempts = 45}) {
  const [app] = await api('apps?filter[bundleId]=' + bundle);
  if (app?.id !== '6851427403') throw Error('La credencial no corresponde a Delipiña');
  for (let n=0;n<attempts;n++) {
    const [build] = await api('builds?filter[app]='+app.id+'&filter[version]='+code+'&filter[preReleaseVersion.version]='+version);
    if (!build || build.attributes.processingState === 'PROCESSING') { await pause(40); continue; }
    if (build.attributes.processingState !== 'VALID') throw Error('Apple: ' + build.attributes.processingState);
    if (build.attributes.usesNonExemptEncryption !== false) {
      const declaration = await api('builds/'+build.id+'/appEncryptionDeclaration');
      if (!declaration || !['APPROVED','IN_COMPLIANCE'].includes(declaration.attributes?.appEncryptionDeclarationState))
        throw Error('Completa o confirma la declaración de cifrado de Delipiña en App Store Connect y reintenta distribuir; no se modificó la declaración');
    }
    const groups = await api('apps/'+app.id+'/betaGroups');
    const group = groups.find(g => g.attributes.isInternalGroup && g.attributes.name === 'Pruebas Delipiña');
    if (!group) throw Error('Grupo interno Pruebas Delipiña no encontrado');
    if (!group.attributes.hasAccessToAllBuilds) {
      const path = 'betaGroups/'+group.id+'/relationships/builds';
      if (!(await api(path+'?limit=200')).some(b => b.id === build.id)) await api(path,'POST',[{type:'builds',id:build.id}]);
    }
    report('TestFlight: '+version+' ('+code+') distribuida a Pruebas Delipiña. No se envió al App Store.');
    return build;
  }
  throw Error('Apple sigue procesando. Reintenta este mismo run; se conserva el número de compilación.');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  await distribute({version:required('VERSION'),code:required('BUILD_CODE')});
