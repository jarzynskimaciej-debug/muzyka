#include <stdlib.h>
#include <string.h>
// LP: T*N; arcs sorted by dst; gar[p]=1 dozwolone śmieci; wrd[p]=1 dozwolona interpunkcja. out[t] = arc (>=0) albo -(p+1)
float vit(const float*LP,int T,int N,int A,const int*src,const int*dst,const int*tok,int P,const unsigned char*gar,const unsigned char*wrd,const float*G,const float*pun,int BL,const float*pen,int NW,const int*lin,int*out){
  float*e=malloc(4*A),*b=malloc(4*P),*R=malloc(4*P);int*RP=malloc(4L*T*P);unsigned char*st=malloc((long)T*A);
  for(int a=0;a<A;a++)e[a]=-1e9;for(int p=0;p<P;p++)b[p]=-1e9;b[0]=0;
  for(int t=0;t<T;t++){const float*l=LP+(long)t*N;int*rp=RP+(long)t*P;unsigned char*s=st+(long)t*A;
    for(int p=0;p<P;p++){R[p]=b[p];rp[p]=-1;}
    for(int a=0;a<A;a++)if(e[a]>R[dst[a]]){R[dst[a]]=e[a];rp[dst[a]]=a;}
    for(int a=0;a<A;a++){float r=R[src[a]];if(e[a]>=r)s[a]=1;else{s[a]=0;e[a]=r;}e[a]+=l[tok[a]]+pen[(long)t*NW+lin[a]];}
    for(int p=0;p<P;p++){float z=l[BL];if(gar[p]&&G[t]>z)z=G[t];if(wrd[p]&&pun[t]>z)z=pun[t];b[p]=R[p]+z;}
  }
  int c;float best=b[P-1];c=-P;for(int a=0;a<A;a++)if(dst[a]==P-1&&e[a]>best){best=e[a];c=a;}
  for(int t=T-1;t>=0;t--){out[t]=c;if(c>=0&&st[(long)t*A+c])continue;int p=c>=0?src[c]:-c-1;int r=RP[(long)t*P+p];c=r<0?-(p+1):r;}
  free(e);free(b);free(R);free(RP);free(st);return best;
}
