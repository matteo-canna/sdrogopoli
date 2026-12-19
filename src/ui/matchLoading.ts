import './styles/matchLoading.css';
import {getLang,boardTitle} from '../i18n';
import {currentBoard} from '../data';
import type {GameState} from '../engine';
import {appearanceOf,characterArt} from './characters';
import {load3d} from './lazy3d';
import {webglAvailable} from './webgl';
import {motionReduced} from './motion';

const labels={
  it:['Tutti al tavolo!','Raduniamo i giocatori…','Vestiamo i personaggi…','Costruiamo il tabellone…','Sistemiamo le pedine…','Si gioca!','Collegato dal telefono'],
  en:['Take your seats!','Gathering players…','Dressing the characters…','Building the board…','Placing the pieces…','Let’s play!','Connected by phone'],
  es:['¡Todos a la mesa!','Reuniendo a los jugadores…','Vistiendo a los personajes…','Construyendo el tablero…','Colocando las fichas…','¡A jugar!','Conectado por teléfono']
};
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function frame(){
  return new Promise<void>(resolve=>{
    const timeout=setTimeout(resolve,150);
    requestAnimationFrame(()=>{clearTimeout(timeout);resolve();});
  });
}
async function painted(){await frame();await frame();}

export function matchLoading(state:GameState,phones:Set<number>){
  const [title,gather,dress,build,place,ready,phone]=labels[getLang()];
  const screen=document.createElement('dialog');
  screen.className='match-load';
  screen.setAttribute('aria-label',title);
  screen.innerHTML=`<section><small></small><h1></h1><div class="ml-stage"></div>
    <footer><strong role="status"></strong><div><progress max="100" value="0"></progress><b>0%</b></div></footer></section>`;
  screen.querySelector('small')!.textContent=boardTitle(currentBoard());
  screen.querySelector('h1')!.textContent=title;
  const stage=screen.querySelector<HTMLElement>('.ml-stage')!;
  const bar=screen.querySelector('progress')!;
  const label=screen.querySelector('strong')!;
  const percent=screen.querySelector('b')!;
  const slots=state.players.map(player=>{
    const seat=document.createElement('div');
    seat.className='ml-seat';
    const slot=document.createElement('div');
    const look=appearanceOf(player);
    const art=new Image();
    art.src=characterArt(look.character);
    art.alt='';
    slot.append(art);
    const name=document.createElement('span');
    if(phones.has(player.id)){
      name.innerHTML='<svg role="img" width="15" height="21" viewBox="0 0 16 22" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="1" width="12" height="20" rx="3"/><path d="M6 17.5h4"/></svg>';
      name.firstElementChild!.setAttribute('aria-label',phone);
    }
    const text=document.createElement('b');
    text.textContent=player.name;
    name.append(text);
    seat.style.setProperty('--seat',look.color);
    seat.append(slot,name);
    stage.append(seat);
    return {slot,look,art};
  });
  const arrange=()=>{
    const n=slots.length;
    const max=innerWidth<560?3:innerWidth<900?4:6;
    const rows=Math.ceil(n/max);
    stage.style.setProperty('--cols',String(Math.ceil(n/rows)));
    stage.style.setProperty('--rows',String(rows));
  };
  arrange();
  window.addEventListener('resize',arrange);
  const total=slots.length+3;
  let done=0;
  function show(message:string){
    const pct=Math.round(done/total*100);
    if(label.textContent!==message)label.textContent=message;
    bar.setAttribute('aria-label',message);
    bar.value=pct;
    percent.textContent=pct+'%';
  }
  show(gather);
  document.body.append(screen);
  screen.addEventListener('cancel',e=>e.preventDefault());
  window.scrollTo({top:0,behavior:'instant'});
  screen.showModal();
  const quick = motionReduced() || document.documentElement.dataset.pace === 'istantanea';
  let cast:ReturnType<typeof import('./three/lineup').lineup>|undefined;
  return {
    async prepare(){
      await painted();
      if(webglAvailable()){
        try{
          const module=await Promise.race([load3d(),wait(8000)]);
          if(module)cast=module.lineup(stage);
        }catch{/* Le figurine locali restano disponibili senza WebGL. */}
      }
      done++;
      show(dress);
      await painted();
      for(const {slot,look,art} of slots){
        if(cast){
          try{cast.add(slot,look);}
          catch{cast.dispose();cast=undefined;}
        }else await Promise.race([art.decode().catch(()=>{}),wait(150)]);
        done++;
        show(dress);
        await frame();
      }
      cast?.show();
      if(cast && !quick)await wait(1050);
      show(build);
      await painted();
    },
    async finish(){
      done=total-1;
      show(place);
      await painted();
      done=total;
      show(ready);
      await wait(quick ? 80 : 320);
    },
    close(){
      window.removeEventListener('resize',arrange);
      screen.close();
      screen.remove();
      cast?.dispose();
    }
  };
}
