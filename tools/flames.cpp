// Regenerate the 64-frame flame atlas from the repo root:
// c++ -O3 -std=c++17 tools/flames.cpp -o /tmp/flames
// /tmp/flames | ffmpeg -v error -f rawvideo -pix_fmt rgb24 -s 2048x2560 -i - -frames:v 1 -quality 89 -y assets/fx/flames.webp
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <vector>

using namespace std;
constexpr int W=256, H=320, N=W*H, loop=64, fade=14;
using Grid=vector<float>;
Grid u(N), v(N,1.6), fuel(N), ux(N), vy(N), fresh(N), divg(N), pressure(N), curl(N);
vector<unsigned char> film(N*loop*3);
float clamp01(float x){return clamp(x,0.f,1.f);}
float sq(float x){return x*x;}
float smooth(float x){x=clamp01(x); return x*x*(3-2*x);}
float at(const Grid &f,float x,float y){
  x=clamp(x,0.f,W-1.01f); y=clamp(y,0.f,H-1.01f);
  const int i=int(y)*W+int(x);
  float a=x-int(x),b=y-int(y);
  return (f[i]*(1-a)+f[i+1]*a)*(1-b)+(f[i+W]*(1-a)+f[i+W+1]*a)*b;
}
#define INTERIOR for(int y=1;y<H-1;++y) for(int x=1,i=y*W+1;x<W-1;++x,++i)

void step(float t){
  // Updraft, entrainment from the sides and a row of unsteady ignition points.
  const float wind=.022f*sin(t*4.3f)+.019f*cos(t*7);
  INTERIOR {
    const float X=x-W*.5f, f=fuel[i];
    u[i]=u[i]*.982f+wind-.00020f*X;
    v[i]=v[i]*.975f+.037f+f*.23f;
    if(y<20){
      float heat=0;
      for(int k=0;k<5;k++){
        float cx=(k-2)*19+6*sin(9*t+k*5.71f)+2*sin(26*t+k*3);
        float src=exp(-sq((X-cx)/(11.f+2*sin(14*t+3*k)))-sq((y-10)*.135f));
        heat+=src*(.96f+.31f*sin(17*t+4*k)+.24f*sin(33*t+6.3f*k));
        u[i]+=src*.6f*sin(17*t+k*4.1f);
        v[i]+=src*(.53f+.35f*sin(24*t+k*1.7f));
      }
      fuel[i]=min(1.22f,max(f,heat));
    }
    curl[i]=.5f*(v[i+1]-v[i-1]-u[i+W]+u[i-W]);
  }
  // Vorticity confinement keeps small folds intact as the air rises.
  INTERIOR {
    float dx=abs(curl[i+1])-abs(curl[i-1]), dy=abs(curl[i+W])-abs(curl[i-W]);
    float a=.19f*curl[i]/sqrt(.0001f+dx*dx+dy*dy);
    u[i]+=a*dy; v[i]-=a*dx;
  }
  INTERIOR divg[i]=.5f*(u[i+1]-u[i-1]+v[i+W]-v[i-W]);
  for(int k=0;k<10;k++) {
    INTERIOR pressure[i]=(pressure[i-1]+pressure[i+1]+pressure[i-W]+pressure[i+W]-divg[i])*.25f;
  }
  INTERIOR {
    u[i]-=.5f*(pressure[i+1]-pressure[i-1]);
    v[i]-=.5f*(pressure[i+W]-pressure[i-W]);
  }
  INTERIOR {
    const float px=x-u[i],py=y-v[i];
    ux[i]=at(u,px,py);vy[i]=at(v,px,py);
    fresh[i]=max(0.f,at(fuel,px,py)-(.0138f+.000018f*y));
  }
  fuel.swap(fresh);u.swap(ux);v.swap(vy);
}

void expose(int n){
  // Emission from the hot boundary of the fuel and the cooler interior.
  const int frame=n%loop;
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){
    float f=fuel[y*W+x];
    float rim=exp(-sq((f-.235f)/.118f));
    float light=(.148f+f*.656f+rim*.41f)*smooth(f*7)*smooth(y*.10f)*smooth((H-y)*.018f);
    light*=smooth(min(x,W-x)*.04f)*(.36f+.64f*smooth((H-y)*.0046f));
    float rgb[]={light*2.17f,light*light*1.34f+.10f*light,light*light*light*light*.75f};
    int dest=((frame/8*H+H-1-y)*W*8+frame%8*W+x)*3;
    for(int k=0;k<3;k++){
      float c=255*clamp01(rgb[k]);
      if(n>=loop)c+=(film[dest+k]-c)*smooth(float(frame)/fade);
      film[dest+k]=static_cast<unsigned char>(c+.5f);
    }
  }
}
int main(){
  for(int n=-32;n<loop+fade;n++){
    for(int j=0;j<3;j++)step(float(3*n+j)/90);
    if(n>=0)expose(n);
  }
  fwrite(film.data(),1,film.size(),stdout);
}
