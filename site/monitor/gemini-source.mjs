// Shared, credential-free allowlist for both sides of the public feed.
export const GEMINI_LOG='https://aistudio.google.com/docs/changelog'
export const GEMINI_BLOG='https://blog.google/innovation-and-ai/models-and-research/gemini-models/'
export const GEMINI_APP='https://blog.google/products-and-platforms/products/gemini/'
export const GEMINI_ORG='google-gemini'
export const GEMINI_CLI='https://github.com/google-gemini/gemini-cli/releases/'
export function isGeminiSource(value){
  if(typeof value!=='string'||value.length>540||/[\x00-\x20\\]/.test(value))return false
  try{
    const u=new URL(value)
    if(u.href!==value||u.protocol!=='https:'||u.username||u.password||u.port||u.search)return false
    if(u.origin==='https://aistudio.google.com')return u.pathname==='/docs/changelog'&&/^#\d\d-\d\d-20\d\d$/.test(u.hash)
    if(u.hash)return false
    if(u.origin==='https://blog.google')return /^\/(?:innovation-and-ai|products-and-platforms)\/(?:[a-z0-9-]+\/){2,7}$/.test(u.pathname)
    return u.origin==='https://github.com'&&/^\/google-gemini\/(?:[\w.-]+|gemini-cli\/releases\/tag\/v\d+\.\d+\.\d+)$/.test(u.pathname)
  }catch{return false}
}
