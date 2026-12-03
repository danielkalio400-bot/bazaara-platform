const retired=()=>Response.json({error:{message:'This legacy demo endpoint is retired. Use the authenticated Admin console.'}},{status:410});
export {retired as GET,retired as POST,retired as PATCH,retired as DELETE};
