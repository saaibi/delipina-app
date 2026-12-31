import {sign} from 'node:crypto'
import {appendFileSync} from 'node:fs'

export function required(name) {
  if (!process.env[name]) throw new Error('Falta configurar ' + name)
  return process.env[name]
}

export function report(message) {
  console.log(message)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n\n')
}

export async function request(url, method = 'GET', data, headers = {}) {
  const res = await fetch(url, {
    method,
    headers: {...(data ? {'Content-Type':'application/json'} : {}), ...headers},
    body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(600000)
  })
  const raw = await res.text()
  if (!res.ok) {
    let message = res.statusText
    try {
      const error = JSON.parse(raw)
      message = error.errors?.map(e=>e.detail || e.title).join(' ') || error.error?.message || error.error_description || message
    } catch {}
    const err = new Error(new URL(url).pathname + ' (' + res.status + '): ' + message.slice(0,600))
    err.status = res.status
    throw err
  }
  return raw ? JSON.parse(raw) : null
}

function jwt() {
  const now = Math.floor(Date.now() / 1000)
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const payload = encode({alg:'ES256',kid:required('APPLE_KEY_ID'),typ:'JWT'}) + '.' +
    encode({iss:required('APPLE_ISSUER_ID'),iat:now-20,exp:now+600,aud:'appstoreconnect-v1'})
  const signature = sign('sha256',Buffer.from(payload),{
    key:required('APPLE_API_KEY'), dsaEncoding:'ieee-p1363'
  })
  return payload + '.' + signature.toString('base64url')
}

export async function apple(path, method, data) {
  const response = await request('https://api.appstoreconnect.apple.com/v1/' + path, method,
    data ? {data} : undefined, {Authorization:'Bearer ' + jwt()})
  return response?.data
}

export const bundle = 'com.delipina.app'
export const ref = (type, id) => ({data:{type,id}})
export const wait = seconds => new Promise(resolve => setTimeout(resolve,seconds*1000))

