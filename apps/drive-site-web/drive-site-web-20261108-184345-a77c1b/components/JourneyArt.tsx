import { ArrowUpRight, LocateFixed, MapPin, ShieldCheck } from 'lucide-react';

export default function JourneyArt() {
  return (
    <div className="hero-art" aria-label="Illustration of the Drive ride-booking experience" role="img">
      <div className="art-grid" />
      <div className="art-shine" />
      <div className="map-path map-path-one" />
      <div className="map-path map-path-two" />
      <div className="map-route"><span className="map-pin origin"/><div className="route-line route-line-a"/><div className="route-line route-line-b"/><span className="map-pin dest"/></div>
      <div className="art-top-caption"><span className="art-top-dot"/> DRIVE / YOUR CITY</div>
      <div className="car-art" aria-hidden="true">
        <svg viewBox="0 0 640 330" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="324" cy="286" rx="278" ry="30" fill="#082724" opacity=".21" />
          <path d="M93 202c8-16 18-28 35-36l61-25 63-78c10-12 24-19 39-19h131c23 0 39 7 54 22l65 80 36 14c18 7 28 18 34 39l9 48c2 11-6 20-17 20H81c-13 0-23-12-20-24l8-23 24-18Z" fill="#F8FBFC" />
          <path d="m190 140 65-79c8-9 20-13 34-13h131c21 0 38 8 50 22l61 77-341-7Z" fill="#133A46" />
          <path d="m258 70-48 68 127 2V58h-49c-12 0-24 5-30 12Z" fill="#3E7484" />
          <path d="m347 58v82l164 4-52-67c-10-12-23-19-40-19h-72Z" fill="#245769" />
          <path d="m191 141 340 6 23 13-385-3 22-16Z" fill="#DCE6E8" />
          <path d="M85 205h526l7 44c1 9-6 17-15 17H79c-12 0-20-10-17-21l8-27 15-13Z" fill="#DBE5E7" />
          <path d="m92 198 47-22 32-11 377 2 34 13 21 20H92Z" fill="#F9FBFB" />
          <path d="M81 213h78l-13 25H67l14-25ZM514 213h91l7 23h-86l-12-23Z" fill="#E0FDF6" />
          <path d="M93 218h40l-10 12H83l10-12ZM537 218h52l8 12h-49l-11-12Z" fill="#D0FFED" />
          <path d="M83 251h514" stroke="#BECFD1" strokeWidth="5" />
          <path d="M230 166h51M436 167h48" stroke="#8AA4A8" strokeWidth="6" strokeLinecap="round" />
          <path d="m322 167-4 64" stroke="#CDDADC" strokeWidth="4" />
          <path d="M329 62v74" stroke="#93BAC1" strokeWidth="3" />
          <path d="M94 199h513" stroke="#E9F1F2" strokeWidth="3" />
          <ellipse cx="177" cy="260" rx="48" ry="48" fill="#182F35" /><ellipse cx="177" cy="260" rx="28" ry="28" fill="#C8D6D9"/><ellipse cx="177" cy="260" rx="14" ry="14" fill="#889FA4"/>
          <ellipse cx="511" cy="260" rx="48" ry="48" fill="#182F35" /><ellipse cx="511" cy="260" rx="28" ry="28" fill="#C8D6D9"/><ellipse cx="511" cy="260" rx="14" ry="14" fill="#889FA4"/>
          <path d="M261 47c10-11 24-17 40-17h105c30 0 50 9 68 31" stroke="white" strokeWidth="4" opacity=".5" strokeLinecap="round" />
        </svg>
      </div>
      <div className="floating-ride-card"><span className="float-small">YOUR JOURNEY</span><span className="float-row"><LocateFixed size={17}/> Pickup confirmed</span><div className="float-divider"/><span className="float-row"><MapPin size={17}/> Where to next?</span><span className="float-card-bottom">Explore ride options <ArrowUpRight size={14}/></span></div>
      <div className="floating-safety"><ShieldCheck size={17}/> Thoughtful safety</div>
      <div className="hero-art-bottom">EVERY RIDE, A NEW POSSIBILITY <span>01 / DRIVE</span></div>
    </div>
  );
}
