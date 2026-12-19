import * as T from 'three';
import type {Appearance} from '../../engine';
import {createCharacter,type Piece,type Reaction} from './characters3d';
import {motionReduced} from '../motion';

// Un solo contesto WebGL, anche con dodici posti. Le celle HTML guidano la disposizione.
export function lineup(stage:HTMLElement){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,100);
  camera.position.z=30;
  const key=new T.DirectionalLight(0xffefd6,2.4);
  key.position.set(3,5,5);
  const rim=new T.DirectionalLight(0xffd7ac,2.8);
  rim.position.set(-4,3,-4);
  scene.add(key,rim,new T.HemisphereLight(0xffffff,0xffc7b1,1.7));
  renderer.domElement.setAttribute('aria-hidden','true');
  renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio));
  stage.append(renderer.domElement);
  const cast:{piece:Piece;slot:HTMLElement;next:number;phase:number}[]=[];
  const gestures:Reaction[]=['cheer','collect','surprise','build'];
  let frame=0,last=performance.now();
  function layout(){
    const rect=stage.getBoundingClientRect();
    const w=rect.width,h=rect.height;
    if(!w||!h)return;
    renderer.setSize(w,h,false);
    camera.right=w/h*10;
    camera.left=0;
    camera.top=10;
    camera.bottom=0;
    camera.updateProjectionMatrix();
    for(const {piece,slot} of cast){
      const cell=slot.getBoundingClientRect();
      piece.root.position.set((cell.left-rect.left+cell.width/2)*10/h,(rect.bottom-cell.bottom+cell.height*.05)*10/h,0);
      piece.root.scale.setScalar(Math.min(cell.height*.64,cell.width*.83)*10/h);
      piece.root.rotation.x=.13;
    }
  }
  function paint(now:number){
    const dt=Math.max(0,Math.min(.08,(now-last)/1000));
    last=now;
    const still = motionReduced() || document.documentElement.dataset.pace === 'istantanea';
    for(const actor of cast){
      if(!still && now>=actor.next && !actor.piece.reacting){
        actor.piece.react(gestures[Math.floor(Math.random()*gestures.length)]);
        actor.next=now+1200+Math.random()*1300;
      }
      actor.piece.update(dt);
      actor.piece.root.rotation.y=still?-.18:.32*Math.sin(now*.0018+actor.phase);
    }
    renderer.render(scene,camera);
    if(!still)frame=requestAnimationFrame(paint);
  }
  function refresh(){
    cancelAnimationFrame(frame);
    layout();
    paint(performance.now());
  }
  const observer=new ResizeObserver(refresh);
  observer.observe(stage);
  return {
    add(slot:HTMLElement,look:Appearance){
      const piece=createCharacter(look,1);
      scene.add(piece.root);
      cast.push({piece,slot,next:performance.now()+Math.random()*320,phase:Math.random()*6.28});
    },
    show(){refresh();stage.classList.add('in-3d');},
    dispose(){
      observer.disconnect();
      cancelAnimationFrame(frame);
      for(const actor of cast)actor.piece.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      stage.classList.remove('in-3d');
    }
  };
}
