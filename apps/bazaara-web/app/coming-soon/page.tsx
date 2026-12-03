export default function ComingSoon() {
  return (
    <main style={{minHeight:'100dvh',display:'grid',placeItems:'center',padding:24,background:'#07152e',color:'#ffffff',fontFamily:'system-ui,sans-serif'}}>
      <section style={{textAlign:'center',maxWidth:540}}>
        <p style={{color:'#93c5fd',letterSpacing:4}}>BAZAARA</p>
        <h1 style={{fontSize:42,margin:'12px 0'}}>Coming soon</h1>
        <p style={{color:'#cbd5e1',lineHeight:1.7}}>This service is still being developed and is not available to the public.</p>
        <a href="/" style={{display:'inline-block',padding:'12px 20px',background:'#2563eb',color:'#ffffff',borderRadius:10,marginTop:18,textDecoration:'none'}}>Back to Bazaara</a>
      </section>
    </main>
  );
}