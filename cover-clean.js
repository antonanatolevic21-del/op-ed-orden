// Find compact light or dark glyphs with similar heights on a shared baseline.
// Only mask their strokes and outline, keeping the space between letters intact.
export function detect({width:w,height:h,data}) {
  const n=w*h, gray=new Uint8Array(n), mask=new Uint8Array(n), queue=new Int32Array(n);
  for(let i=0;i<n;i++) gray[i]=(data[4*i]*3+data[4*i+1]*6+data[4*i+2])/10;
  for(const light of [true,false]) {
    const seen=new Uint8Array(n), boxes=[];
    for(let i=0;i<n;i++) seen[i]=light ? gray[i]<196 : gray[i]>58;
    for(let start=0;start<n;start++) {
      if(seen[start]) continue;
      let count=1,l=w,r=0,t=h,b=0,edges=0,contrast=0;
      seen[start]=1;queue[0]=start;
      for(let j=0;j<count;j++){
        const p=queue[j],x=p%w,y=Math.floor(p/w);
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        for(let k=0;k<4;k++){
          const q=k===0?p-w:k===1?p+w:k===2?(x?p-1:-1):(x<w-1?p+1:-1);
          if(q<0||q>=n)continue;
          if(!seen[q]){seen[q]=1;queue[count++]=q;}
          else if(light?gray[q]<196:gray[q]>58){edges++;contrast+=Math.abs(gray[q]-gray[p]);}
        }
      }
      const a=r-l+1,d=b-t+1;
      if(d<Math.max(5,h*.009)||d>h*.125||a>d*3||a<2||count<8||(count>a*d*.93&&a>d*.48)||contrast<edges*27)continue;
      boxes.push({l,r,t,b,d,pixels:queue.slice(0,count)});
    }
    boxes.sort((a,b)=>a.l-b.l);
    for(let i=0;i<boxes.length;i++){
      const a=boxes[i],group=[a];
      for(let j=i+1;j<boxes.length;j++){
        const c=boxes[j];
        if(c.l-a.r>6*a.d)break;
        if(c.l<group.at(-1).r-1||Math.abs(c.b-a.b)>.26*a.d||Math.abs(c.d-a.d)>.36*a.d)continue;
        if(c.l-group.at(-1).r>1.65*a.d)break;
        group.push(c);
      }
      if(group.length<3)continue;
      // Include descenders and narrow marks alongside the identified line.
      const end=group.at(-1).r;
      for(let j=i;j<boxes.length&&boxes[j].l<=end+a.d*.85;j++){
        const c=boxes[j];
        if(!c.done && c.d<=a.d*1.48 && c.t>=a.t-a.d*.5 && c.b<=a.b+a.d*.48 && c.b>=a.t)
          group.push(c);
      }
      for(const c of group){
        if(c.done)continue;
        c.done=true;
        const pad=Math.max(3,Math.ceil(c.d*.17));
        for(const p of c.pixels){
          const x=p%w,y=Math.floor(p/w);
          for(let row=Math.max(0,y-pad);row<=Math.min(h-1,y+pad);row++)
            mask.fill(1,row*w+Math.max(0,x-pad),row*w+Math.min(w,x+pad+1));
        }
      }
    }
  }
  return mask;
}

// Fill inward in distance order, then relax the seams inside the mask only.
export function restore(source,mask) {
  const {width:w,height:h}=source,n=w*h;
  const result=new ImageData(source.data.slice(),w,h),data=result.data;
  const pending=mask.slice(),queue=new Int32Array(n);
  let length=0;
  for(let i=0;i<n;i++)if(mask[i]&&((i>=w&&!mask[i-w])||(i<n-w&&!mask[i+w])||
      (i%w&&!mask[i-1])||(i%w<w-1&&!mask[i+1]))){pending[i]=2;queue[length++]=i;}
  for(let pass=0;pass<=16;pass++){
    for(let j=0;j<length;j++){
      const p=queue[pass%2?length-j-1:j],x=p%w;
      let count=0,r=0,g=0,b=0;
      for(let k=0;k<4;k++){
        const q=k===0?p-w:k===1?p+w:k===2?(x?p-1:-1):(x<w-1?p+1:-1);
        if(q<0||q>=n)continue;
        if(pending[q]){
          if(pending[q]===1){pending[q]=2;queue[length++]=q;}
          continue;
        }
        count++;r+=data[q*4];g+=data[q*4+1];b+=data[q*4+2];
      }
      pending[p]=0;
      if(count){data[p*4]=r/count;data[p*4+1]=g/count;data[p*4+2]=b/count;}
    }
  }
  return result;
}

export async function reviewCover(blob, options = {}) {
  if(blob.size>12*1024*1024)throw Error('Размер файла превышает 12 МБ.');
  const bitmap=await createImageBitmap(blob);
  const scale=Math.min(1,1920/bitmap.width,1080/bitmap.height);
  const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
  const box=document.createElement('dialog');
  box.className='cover-review';
  box.setAttribute('aria-label','Обложка трека');
  box.innerHTML=`
    <header><strong>Обложка трека</strong><button data-close aria-label="Закрыть">✕</button></header>
    <div class="cr-row"><button data-mode="original">Оригинал</button><button data-mode="mask">Выделение</button><button data-mode="result">Результат</button></div>
    <div class="cr-stage"><canvas></canvas></div>
    <div class="cr-row"><button data-auto>Найти титры</button><button data-tool="draw">Кисть</button><button data-tool="erase">Ластик</button>
    <input aria-label="Размер кисти" type="range" min="3" max="100" value="24"><button data-undo>Отменить штрих</button><button data-clear>Сбросить</button></div>
    <p role="status"></p>
    <footer><button data-original>Сохранить оригинал</button><button data-save>Сохранить без титров</button></footer>`;
  const find=s=>box.querySelector(s), canvas=find('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  canvas.width=w;canvas.height=h;
  ctx.drawImage(bitmap,0,0,w,h);bitmap.close();
  const original=ctx.getImageData(0,0,w,h);
  const layer=document.createElement('canvas');layer.width=w;layer.height=h;
  const brush=layer.getContext('2d',{willReadFrequently:true});
  const history=[];
  let mode='original',tool='draw',result=null,point=null,changed=false;
  const read=()=>{const pixels=brush.getImageData(0,0,w,h).data;const mask=new Uint8Array(w*h);for(let i=0;i<mask.length;i++)mask[i]=Number(pixels[4*i+3]>16);return mask;};
  function write(mask){
    const pixels=brush.createImageData(w,h);
    for(let i=0;i<mask.length;i++)if(mask[i])pixels.data.set([255,50,123,255],4*i);
    brush.putImageData(pixels,0,0);
    result=null;changed=mask.includes(1);
  }
  function remember(){if(history.length>=8)history.shift();history.push(read());}
  function show(next){
    mode=next;
    if(mode==='result'&&changed&&!result)result=restore(original,read());
    ctx.putImageData(mode==='result'&&result?result:original,0,0);
    if(mode==='mask'){ctx.globalAlpha=.58;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;}
    canvas.style.cursor=mode==='mask'?'crosshair':'default';
    for(const el of box.querySelectorAll('[data-mode],[data-tool]'))
      el.setAttribute('aria-pressed',String(el.dataset.mode===mode||(mode==='mask'&&el.dataset.tool===tool)));
    find('[data-undo]').disabled=!history.length;
    find('[data-save]').disabled=!changed;
    find('[data-save]').textContent=mode==='result'?'Сохранить без титров':'Посмотреть результат';
    find('p').textContent=mode==='mask'?'Закрась титры кистью. Ластиком убери лишнее выделение.':
      changed?'Сравни с оригиналом. Если задет рисунок, поправь выделение ластиком.':'Титры не найдены. Можно выделить их кистью или сохранить оригинал.';
  }
  if(options.fromPlayer){
    const label=document.createElement('label');
    label.style.cssText='display:flex;align-items:center;gap:7px;cursor:pointer;margin:8px 0;color:#eadcff;font-weight:600';
    label.innerHTML='<input type="checkbox" data-send-credits> Обложка с титрами · в подборку на 21:00';
    find('footer').before(label);
    const flag=label.querySelector('input');
    flag.onchange=()=>{
      if(flag.checked) show('original');
      find('[data-original]').textContent=flag.checked?'Сохранить с меткой':'Сохранить оригинал';
      find('[data-save]').hidden=flag.checked;
    };
  }
  function automatic(){
    const mask=detect(original);
    write(mask);show(changed?'result':'original');
  }
  for(const el of box.querySelectorAll('[data-mode]'))el.onclick=()=>show(el.dataset.mode);
  for(const el of box.querySelectorAll('[data-tool]'))el.onclick=()=>{tool=el.dataset.tool;show('mask');};
  find('[data-auto]').onclick=()=>{remember();automatic();};
  find('[data-clear]').onclick=()=>{remember();write(new Uint8Array(w*h));show('mask');};
  find('[data-undo]').onclick=()=>{if(history.length){write(history.pop());show('mask');}};
  function stroke(event){
    const rect=canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)*w/rect.width,y=(event.clientY-rect.top)*h/rect.height;
    brush.globalCompositeOperation=tool==='erase'?'destination-out':'source-over';
    brush.lineWidth=Number(find('input').value)*w/rect.width;
    brush.strokeStyle='#ff327b';brush.lineCap='round';brush.beginPath();
    brush.moveTo(point?.x??x,point?.y??y);brush.lineTo(x+.001,y);brush.stroke();
    point={x,y};result=null;changed=true;show('mask');
  }
  canvas.onpointerdown=e=>{if(mode!=='mask'||!e.isPrimary)return;canvas.setPointerCapture(e.pointerId);remember();stroke(e);};
  canvas.onpointermove=e=>{if(point&&e.isPrimary)stroke(e);};
  canvas.onlostpointercapture=()=>{point=null;changed=read().includes(1);show(mode);};
  box.onkeydown=e=>e.stopPropagation();
  document.body.append(box);
  try {
    box.showModal();
    automatic();
    return await new Promise(resolve=>{
      box.oncancel=e=>{e.preventDefault();resolve(null);};
      find('[data-close]').onclick=()=>resolve(null);
      find('[data-original]').onclick=()=>{
        options.coverHasCredits=Boolean(find('[data-send-credits]')?.checked);
        resolve(blob);
      };
      find('[data-save]').onclick=()=>{
        if(mode!=='result'){show('result');return;}
        canvas.toBlob(file=>{if(file)resolve(file);else find('p').textContent='Не удалось подготовить изображение.';},'image/png');
      };
    });
  } finally {box.close();box.remove();}
}
