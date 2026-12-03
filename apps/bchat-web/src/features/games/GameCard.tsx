'use client';
import {useEffect,useState} from 'react';
import {api,BASE} from '../../lib/client';
import {Icon} from '../../components/ui';
import {gameName,type GameKind,type GameSession} from '../../../../../packages/bchat-core/src/games';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../../packages/platform-sync/src/react";


export function useGameInvitations(conversationId:string,ids:string[]){
const __bzEffectGuard0=useSyncGuard();

 const [games,setGames]=useState<Record<string,GameSession>>({});
 const key=[...new Set(ids)].sort().slice(0,50).join(',');
 useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
if(!key){((value:Parameters<typeof setGames>[0])=>__bzEffectCurrent0()?setGames(value):undefined)({});return;}let alive=true,running=false;const ac=new AbortController();
  const refresh=async()=>{if(running||document.hidden)return;running=true;try{const result=await api.get<{games:GameSession[]}>(BASE+'/conversations/'+conversationId+'/games',{query:{ids:key},maxRetries:0,signal:ac.signal});if(alive)((value:Parameters<typeof setGames>[0])=>__bzEffectCurrent0()?setGames(value):undefined)(Object.fromEntries(result.games.map(g=>[g.id,g])));}catch{/* Cards remain openable when a background refresh is interrupted. */}finally{running=false;}};
  void refresh();const timer=setInterval(()=>void refresh(),6000);window.addEventListener('bchat:game-change',refresh);window.addEventListener('focus',refresh);
  return()=>{alive=false;ac.abort();clearInterval(timer);window.removeEventListener('bchat:game-change',refresh);window.removeEventListener('focus',refresh);};
 },[conversationId,key],["account","chat","notifications"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setGames({});}});return games;
}
export function GameArtwork({kind}:{kind:GameKind}){
 const four=kind==='connect-four';return <span className={'bc-game-art '+(four?'is-four':'is-tic')} aria-hidden="true">{Array.from({length:four?20:9},(_,i)=><i key={i} className={four?(i%5===1||i===17?'is-ice':i%3===0?'is-blue':''):i===0||i===4||i===8?'is-cross':i===2||i===6?'is-ring':''}>{!four&&(i===0||i===4||i===8?'×':i===2||i===6?'○':'')}</i>)}</span>;
}
export default function GameCard({type,game,viewerId,open}:{type:GameKind;game?:GameSession;viewerId:string;open:()=>void}){
 return <button type="button" className="bc-game-message" onClick={open}><GameArtwork kind={type}/><span className="bc-game-message-text"><small>BCHAT GAMES</small><strong>{gameName(type)}</strong><span>{!game?'Open game invitation':game.status==='invited'?game.hostId===viewerId?'Invitation sent':'You’re invited to play':game.status==='active'?'Game in progress':game.status==='finished'?game.round.winner==='draw'?'Draw · play again':'Round complete · play again':game.status==='declined'?'Invitation declined':'Invitation cancelled'}</span><b>{game?.status==='active'?'Continue game':game?.status==='finished'?'View result':'Open invitation'} <Icon name="next" size={14}/></b></span></button>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
