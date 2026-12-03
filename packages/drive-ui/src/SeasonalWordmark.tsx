'use client';
/** Text treatment only: the approved Bazaara symbol and existing layout remain separate. */
export default function SeasonalWordmark(){return <strong className="d-opening-wordmark d-seasonal-wordmark" aria-label="BAZAARA"><span aria-hidden="true">{'BAZAARA'.split('').map((letter,index)=><span className="d-seasonal-letter" key={index}>{letter}</span>)}</span></strong>;}
