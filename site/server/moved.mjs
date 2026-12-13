// A fixed target avoids forwarding secrets in links or replaying form submissions.
export default {
 fetch(request){
  const read=['GET','HEAD'].includes(request.method)
  return new Response(null,{status:read?302:410,headers:{
   'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
   ...(read?{Location:'https://orbit-echo.pages.dev/'}:{})
  }})
 }
}
