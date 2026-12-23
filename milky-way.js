// NASA SVS Deep Star Maps 2020. The celestial map is centred on RA=0,
// with RA increasing to the left. The foreground stars are a separate layer.
const milkyWay = (() => {
  const levels=[], surface=document.createElement('canvas');
  const g=surface.getContext('2d');
  let previous, frame;

  function load(url){
    const image=new Image();
    image.onload=()=>{
      // Downsample once for wide fields so faint structure doesn't shimmer
      // when the view moves. Use the full map for close views.
      const tile=document.createElement('canvas');
      const c=tile.getContext('2d',{willReadFrequently:true});
      c.imageSmoothingQuality='high';
      for(let w=image.width;w>=512;w/=2){
        tile.width=w;tile.height=w/2;
        c.drawImage(image,0,0,w,w/2);
        levels.push(c.getImageData(0,0,w,w/2));
      }
      tile.width=tile.height=1;
      draw();
    };
    image.src=url;
  }

  function sample(data,a,b,row,fx,fy){
    const top=data[a]+fx*(data[b]-data[a]);
    const bottom=data[a+row]+fx*(data[b+row]-data[a+row]);
    return top+fy*(bottom-top);
  }

  function render(w,h,originY,scale,forward,right,up){
    if(!levels.length)return;
    // Limit work during continuous motion. A stationary view uses the display's
    // pixel density, capped at 2x and at the angular resolution of the map.
    const density=Math.min(devicePixelRatio,2,Math.sqrt((animation||drag?190000:1500000)/(w*h)));
    const width=Math.round(w*density),height=Math.round(h*density);
    const key=[width,height,w,h,originY,scale,az,alt,rotation].join('/');
    if(previous!==key){
      previous=key;
      if(!frame||surface.width!==width||surface.height!==height){
        surface.width=width;surface.height=height;
        frame=g.createImageData(width,height);
      }
      const texture=levels.find(level=>level.width/2<scale*density*4) || levels.at(-1);
      const tw=texture.width, tex=texture.data, row=4*tw, output=frame.data;
      const radiansToPixels=tw/(2*Math.PI);
      // Express the three J2000 axes in the camera basis. Transpose the
      // same orthogonal rotation that maps catalogue stars to the horizon.
      const basis=rotation.map(([n,west,z])=>{
        const v=[-west,n,z];
        return [dot(v,right),dot(v,up),dot(v,forward)];
      });
      const [[ax,ay,az0],[bx,by,bz],[cx,cy,cz]]=basis;
      let i=0;
      for(let j=0;j<height;j++){
        const y=(originY-(j+.5)*h/height)/scale;
        for(let k=0;k<width;k++,i+=4){
          const x=((k+.5)*w/width-w/2)/scale;
          // Inverse stereographic projection, length 1-z before normalization.
          const z=(1-x*x-y*y)*.5;
          if(x*right[2]+y*up[2]+z*forward[2]<0 || 1/(1-z)<.05){
            output[i+3]=0;
            continue;
          }
          const ra=Math.atan2(bx*x+by*y+bz*z,ax*x+ay*y+az0*z);
          const dec=Math.asin(Math.max(-1,Math.min(1,(cx*x+cy*y+cz*z)/(1-z))));
          const u=tw*.5-ra*radiansToPixels-.5;
          const v=Math.max(0,Math.min(tw*.5-1.001,tw*.25-dec*radiansToPixels-.5));
          const left=Math.floor(u),top=Math.floor(v),fx=u-left,fy=v-top;
          // Horizontal wrap is essential at RA=12h.
          const a=top*row+4*(left&(tw-1)),b=top*row+4*((left+1)&(tw-1));
          const r=sample(tex,a,b,row,fx,fy),green=sample(tex,a+1,b+1,row,fx,fy);
          const blue=sample(tex,a+2,b+2,row,fx,fy);
          const light=.35*r+.45*green+.20*blue;
          // Keep the sky dark away from the disk, and preserve the warmer
          // tint of the central bulge under the chart's cool night palette.
          output[i]=175+1.4*(r-light);
          output[i+1]=197+1.4*(green-light);
          output[i+2]=225+1.4*(blue-light);
          output[i+3]=Math.min(180,(light-17)*1.8);
        }
      }
      g.putImageData(frame,0,0);
    }
    ctx.drawImage(surface,0,0,w,h);
  }
  return {load,render,ready:()=>levels.length>0};
})();
