import {apple,required} from './stores.mjs';
const rows=await apple('builds?filter[app]=6851427403&filter[version]='+required('BUILD_CODE')+'&filter[preReleaseVersion.version]='+required('VERSION'));
if (rows[0] && rows[0].attributes.processingState !== 'INVALID' && rows[0].attributes.processingState !== 'FAILED') {
  console.error('::notice::La compilación ya está cargada; solo se comprobará su distribución en TestFlight.');
  console.log('exists=true');
} else if (rows.length) throw Error('La compilación existente fue rechazada por procesamiento; requiere una nueva entrega');
else console.log('exists=false');
