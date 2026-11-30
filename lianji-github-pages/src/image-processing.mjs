// Choose polarity from the screenshot margins; preserve glyphs and decimal points.
export function preparePixels(data, width, height) {
  const samples=[];
  for(let y=0;y<height;y+=Math.max(1,Math.floor(height/100)))for(const x of [Math.floor(width*.02),Math.floor(width*.98)]){
    const i=(y*width+x)*4;samples.push(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722);
  }
  samples.sort((a,b)=>a-b);const invert=samples[Math.floor(samples.length/2)]<150;
  for(let i=0;i<data.length;i+=4){let v=Math.round(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722);if(invert)v=255-v;data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;}
  return data;
}

// Title crops retain color and use the original pixels before scaling.
export function prepareTitlePixels(data,width,height){
 const samples=[];
 for(let y=0;y<height;y+=Math.max(1,Math.floor(height/20)))for(const x of [0,width-1]){const i=(y*width+x)*4;samples.push((data[i]+data[i+1]+data[i+2])/3);}
 samples.sort((a,b)=>a-b);
 if(samples[Math.floor(samples.length/2)]<150)for(let i=0;i<data.length;i+=4){data[i]=255-data[i];data[i+1]=255-data[i+1];data[i+2]=255-data[i+2];data[i+3]=255;}
 return data;
}
