// Klatki obrazu dla telewizora: tło stoi, w prawej kolumnie przewija się tekst, śpiewane słowo wypełnia się od lewej.
// klatki tlo.rgb pasek(x,y,w,h) tekst.gray W H uklad.bin czas fps -> yuv420p na wyjście
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define FW 1920
#define FH 1080
#define CX 770          // kolumna z tekstem
#define CW 1080
typedef struct{int n,gap,y0,y1;float a,b;}Line; typedef struct{int x0,x1,y0,y1;float s,e;}Word;
static float cl(float x){return x<0?0:x>1?1:x;} static float ez(float x){x=cl(x);return x*x*(3-2*x);}
static unsigned char Y0[FW*FH],U0[FW*FH/4],V0[FW*FH/4],F[FW*FH*3/2]; static float al[CW*FH];
int main(int c,char**v){
  FILE*f=fopen(v[1],"rb");unsigned char*R=malloc(FW*FH*3);if(fread(R,3,FW*FH,f)!=FW*FH)return 1;fclose(f);
  int bx=atoi(v[2]),by=atoi(v[3]),bw=atoi(v[4]),bh=atoi(v[5]);
  int W=atoi(v[7]),H=atoi(v[8]);unsigned char*T=calloc(W*(size_t)(H+1),1);f=fopen(v[6],"rb");if(H&&fread(T,1,W*(size_t)H,f)!=W*(size_t)H)return 2;fclose(f);
  float dur=atof(v[10]);int fps=atoi(v[11]);int N=0;f=fopen(v[9],"rb");if(fread(&N,4,1,f)!=1)N=0;Line*L=calloc(N+1,sizeof*L);Word**S=calloc(N+1,sizeof*S);
  for(int i=0;i<N;i++){if(!fread(&L[i],sizeof(Line),1,f))return 3;S[i]=malloc(sizeof(Word)*L[i].n);if(fread(S[i],sizeof(Word),L[i].n,f)!=(size_t)L[i].n)return 4;}fclose(f);
  // rozrzut (dithering) przeciw pasom na gładkim tle
  static const int by4[16]={0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5};
  for(int y=0;y<FH;y++)for(int x=0;x<FW;x++){unsigned char*p=R+3*(y*FW+x);float d=(by4[(y&3)*4+(x&3)]+.5f)/16;Y0[y*FW+x]=(int)(16+(.2126f*p[0]+.7152f*p[1]+.0722f*p[2])*219/255+d);}
  for(int y=0;y<FH/2;y++)for(int x=0;x<FW/2;x++){float r=0,g=0,b=0;for(int j=0;j<2;j++)for(int i=0;i<2;i++){unsigned char*p=R+3*((2*y+j)*FW+2*x+i);r+=p[0];g+=p[1];b+=p[2];}r/=4;g/=4;b/=4;float yy=.2126f*r+.7152f*g+.0722f*b;U0[y*FW/2+x]=(int)(128+(b-yy)/1.8556f*224/255+.5f);V0[y*FW/2+x]=(int)(128+(r-yy)/1.5748f*224/255+.5f);}
  unsigned char*Yf=F,*Uf=F+FW*FH,*Vf=Uf+FW*FH/4;memcpy(Yf,Y0,FW*FH);memcpy(Uf,U0,FW*FH/4);memcpy(Vf,V0,FW*FH/4);
  static float vm[FH];for(int y=0;y<FH;y++)vm[y]=ez((y-60)/150.f)*ez((FH-50-y)/210.f);
  int total=(int)ceil(dur*fps);float *I=calloc(N+1,4),*q=calloc(N+1,4);double key=-1;int lp=-1;
  const float AT=430,UP=.18f,ST=.42f,FD=.28f;
  #define MID(i) ((L[i].y0+L[i].y1)*.5f)
  for(int k=0;k<total;k++){float t=(k+.5f)/fps;
    if(N){
      int cur=-1;while(cur+1<N&&L[cur+1].a-UP<=t)cur++;
      float to=cur<0?MID(0)+60:MID(cur),fr=cur<=0?MID(0)+60:MID(cur-1),pr=cur<0?1:(t-(L[cur].a-UP))/ST;
      // krótkie wiersze: start ruchu z miejsca, w którym skończył się poprzedni ruch
      if(cur>0){float p2=ez((L[cur].a-L[cur-1].a)/ST),f2=cur==1?MID(0)+60:MID(cur-2);fr=f2+(fr-f2)*p2;}
      float sc=roundf(fr+(to-fr)*ez(pr)-AT);
      double h=sc*7.1;float word=0;
      for(int i=0;i<N;i++){float on=cur<0?0:i==cur?ez((t-(L[i].a-UP))/FD):i==cur-1?1-ez((t-(L[cur].a-UP))/FD):0;float past=i<cur?1-(i==cur-1?on:0):0;q[i]=on;I[i]=.44f+(.28f-.44f)*past;h+=(on*(i+1)*13.7+past*(i+3)*3.3);
        if(on>0)for(int w=0;w<L[i].n;w++){Word*z=&S[i][w];float p=cl((t-z->s)/(z->e-z->s));word+=p*(w+1);}}
      h+=word*101.3;
      if(h!=key){key=h;memset(al,0,sizeof al);
        for(int i=0;i<N;i++){int a=L[i].y0-(int)sc,b=L[i].y1-(int)sc;if(b<=0||a>=FH)continue;float on=q[i];
          if(L[i].gap){for(int w=0;w<L[i].n;w++){Word*z=&S[i][w];float p=ez((t-z->s)/(z->e-z->s)),g=on*(.3f+.7f*p);for(int y=z->y0;y<z->y1;y++){int Yy=y-(int)sc;if(Yy<0||Yy>=FH)continue;for(int x=z->x0;x<z->x1&&x<CW;x++)al[Yy*CW+x]=T[y*W+x]*g/255;}}continue;}
          for(int y=L[i].y0;y<L[i].y1&&y<H;y++){int Yy=y-(int)sc;if(Yy<0||Yy>=FH)continue;for(int x=0;x<CW&&x<W;x++)al[Yy*CW+x]=T[y*W+x]*I[i]/255;}
          if(on>0)for(int w=0;w<L[i].n;w++){Word*z=&S[i][w];float p=(t-z->s)/(z->e-z->s);if(p<=0)continue;float ed=z->x0+(z->x1-z->x0+14)*cl(p);
            for(int y=z->y0;y<z->y1&&y<H;y++){int Yy=y-(int)sc;if(Yy<0||Yy>=FH)continue;for(int x=z->x0;x<z->x1&&x<CW;x++){float m=p>=1?1:cl((ed-x)/14);if(m<=0)break;float g=I[i]+(1-I[i])*m*on;al[Yy*CW+x]=T[y*W+x]*g/255;}}}
        }
        for(int y=0;y<FH;y++)for(int x=0;x<CW;x++){float a=al[y*CW+x]*vm[y];al[y*CW+x]=a;int o=y*FW+CX+x;Yf[o]=a>0?(int)(Y0[o]+(235-Y0[o])*a+.5f):Y0[o];}
        for(int y=0;y<FH/2;y++)for(int x=0;x<CW/2;x++){float a=(al[2*y*CW+2*x]+al[2*y*CW+2*x+1]+al[(2*y+1)*CW+2*x]+al[(2*y+1)*CW+2*x+1])/4;int o=y*FW/2+CX/2+x;Uf[o]=a>0?(int)(U0[o]+(128-U0[o])*a+.5f):U0[o];Vf[o]=a>0?(int)(V0[o]+(128-V0[o])*a+.5f):V0[o];}
      }
    }
    int px=(int)(bw*cl(t/dur)+.5f);if(px!=lp){lp=px;for(int y=0;y<bh;y++)for(int x=0;x<px;x++){float dy=y+.5f-bh/2.f,dx=x<bh/2?bh/2.f-x-.5f:x>=px-bh/2?x+.5f-(px-bh/2.f):0;float a=cl(bh/2.f+.5f-sqrtf(dx*dx+dy*dy));int o=(by+y)*FW+bx+x;Yf[o]=(int)(Y0[o]+(235-Y0[o])*a+.5f);}}
    if(fwrite(F,1,sizeof F,stdout)!=sizeof F)return 5;
  }
  return 0;
}
