export const bundle = 'com.delipina.app';
export const baseCommit = '52df434f8749c48cc31158b3f496d4aa89c2a820';
export function releaseVersion(number) {
  if (!Number.isSafeInteger(number) || number < 1 || number > 9000) throw Error('Número de entrega inválido');
  return {version: '1.0.' + (24 + number), code: 26 + number};
}
export function alphaAction(track, code) {
  if (track.track !== 'alpha') throw Error('Solo se permite la prueba cerrada Alpha');
  const releases = track.releases || [];
  if (releases.some(r => r.versionCodes?.some(v => Number(v) > code))) return 'newer';
  if (releases.some(r => r.status === 'completed' && r.versionCodes?.includes(String(code)))) return 'done';
  if (releases.some(r => r.status !== 'completed')) throw Error('Hay otra entrega activa o en borrador en Alpha; se conserva');
  return 'publish';
}
