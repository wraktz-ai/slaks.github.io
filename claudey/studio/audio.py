# Builds the soundtrack: ElevenLabs voice + synthesized effects and a light backing track, timed to scene.js
import sys, numpy as np, soundfile as sf, subprocess
from scipy.signal import butter, sosfilt, fftconvolve
SR=48000; DUR=8.0; V0=1.55; n=int(SR*DUR); R=np.random.default_rng(4); BEAT=.507
v=lambda t:V0+t; POP,NAME,JUMP,LAND,WINK=1.2,v(1.40),v(3.52),v(3.52)+.58,6.66
music=np.zeros((n,2)); fx=np.zeros((n,2))
def put(bus,t,x,g=1,pan=0):
    i=int(t*SR); 
    if i<0: x=x[-i:]; i=0
    x=x[:max(0,n-i)]; a=(pan+1)*np.pi/4; bus[i:i+len(x),0]+=x*g*np.cos(a)*1.2; bus[i:i+len(x),1]+=x*g*np.sin(a)*1.2
T=lambda d:np.arange(int(d*SR))/SR
hz=lambda m:440*2**((m-69)/12)
def fade(x,a=.002,b=.01): k=int(a*SR); j=int(b*SR); x=x.copy(); x[:k]*=np.linspace(0,1,k); x[-j:]*=np.linspace(1,0,j); return x
def filt(x,lo=None,hi=None,o=2):
    if lo: x=sosfilt(butter(o,lo,'hp',fs=SR,output='sos'),x)
    if hi: x=sosfilt(butter(o,hi,'lp',fs=SR,output='sos'),x)
    return x
def uke(m,d=1.1,br=1.):            # soft nylon string: harmonics that die faster the higher they are
    t=T(d); f=hz(m); y=0
    for k in range(1,13):
        fk=f*k*np.sqrt(1+.00012*k*k)
        if fk>9000: break
        y=y+np.sin(np.pi*k*.21)/k**1.25*np.exp(-t*(3.0+1.25*k*br))*np.sin(2*np.pi*fk*t+R.random()*.4)
    return fade(y+filt(R.normal(size=len(t)),1500,5000)*np.exp(-t*260)*.10,.0015,.05)
def mar(m,d=.9): t=T(d); f=hz(m); return fade(np.sin(2*np.pi*f*t)*np.exp(-t*6.5)+.32*np.sin(2*np.pi*f*3.93*t)*np.exp(-t*22)+.10*np.sin(2*np.pi*f*9.2*t)*np.exp(-t*55),.001,.05)
def bell(m,d=1.6): t=T(d); f=hz(m); return fade(sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t*k) for r,a,k in [(1,1,2.6),(2.0,.35,4),(2.76,.30,6),(5.40,.14,11)] if f*r<16000),.001,.1)
def bass(m,d=.45): t=T(d); f=hz(m); return fade((np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)*np.exp(-t*9))*np.exp(-t*5.5),.004,.04)
def slide(f0,f1,d,vib=0): t=T(d); u=t/d; f=f0*(f1/f0)**(u**.8)*(1+vib*np.sin(2*np.pi*17*t)*(1-u)); p=2*np.pi*np.cumsum(f)/SR; return fade((np.sin(p)+.18*np.sin(2*p))*np.sin(np.pi*u**.7)**.8,.004,.02)
def puffn(d,lo,hi,k): t=T(d); return fade(filt(R.normal(size=len(t)),lo,hi)*np.exp(-t*k)*(1-np.exp(-t*300)),.001,.02)
def whoosh(d,lo,hi): t=T(d); u=t/d; x=R.normal(size=len(t)); return fade((filt(x,lo,hi*.5)*(1-u)+filt(x,lo*2,hi)*u)*np.sin(np.pi*u**1.5)**2,.01,.02)

# --- backing track: tiptoe intro, then I / V / I, vi-IV-V, and a IV-V-I finish on the jump ---
C=[60,64,67,72]; G=[59,62,67,71]; Am=[60,64,69,72]; F=[60,65,69,72]
for t,m in [(.25,60),(.44,64),(.62,67),(.82,66)]: put(music,t,uke(m,.5,1.8),.30); put(music,t,mar(m+12,.3),.07)
def strum(t,ch,g=.17,up=False):
    for i,m in enumerate(ch[::-1] if up else ch): put(music,t+i*.011,uke(m+R.normal()*.02,1.2),g*(1-.07*i),pan=(i-1.5)*.18)
plan=[(3,C),(4,G),(5,G),(6,C),(7,C),(8,Am),(9,F),(10,F),(11,G)]
root={id(C):36+12,id(G):43,id(Am):45,id(F):41}
for b,ch in plan:
    t=b*BEAT; put(music,t,bass(root[id(ch)]),.30); strum(t,ch,.13); strum(t+BEAT*.5+.012,ch,.09,True)
    for j in range(4): put(music,t+j*BEAT/4,fade(filt(R.normal(size=int(.045*SR)),6500,13000)*np.exp(-T(.045)*70),.002,.01),.05*(1.5 if j==2 else .7),pan=.35)
t=12*BEAT; put(music,t,bass(36+12,1.2),.34); strum(t,[60,64,67,72,76],.19); [put(music,t+i*.055,bell(m,1.9),.055,pan=-.3+i*.2) for i,m in enumerate([84,88,91,96])]
t=14*BEAT; strum(t,[60,67,72,76],.13); put(music,t,bass(48,.7),.22)

# --- effects ---
put(fx,.22,slide(300,560,.20),.085); put(fx,.22,puffn(.25,500,3500,16),.05)
for t,m in [(.60,88),(.78,91)]: put(fx,t,mar(m,.18),.055)                    # blinks
put(fx,1.0,slide(430,250,.17),.085)                                           # ducks down
put(fx,POP-.01,slide(260,980,.13),.20); put(fx,POP,puffn(.45,350,4200,11),.26); put(fx,POP+.05,whoosh(.30,400,5000),.10)
for i,m in enumerate([67,72,74,76,79,81,84]):                                 # one note per letter
    t=NAME+i*.072+.03; put(fx,t,mar(m),.21,pan=-.6+i*.2); put(fx,t,bell(m+12,.7),.035,pan=-.6+i*.2); put(fx,t-.01,slide(420+i*55,900+i*90,.05),.07,pan=-.6+i*.2)
put(fx,JUMP-.10,whoosh(.42,500,6500),.13); put(fx,JUMP,slide(330,1250,.30,.012),.085)
for p,dt in [(-.6,0),(.6,.045)]: put(fx,JUMP+.05+dt,puffn(.22,250,6000,26),.30,p); put(fx,JUMP+.05+dt,slide(190,70,.10),.30,p)
for _ in range(46): put(fx,JUMP+.12+R.exponential(.32),puffn(.02,3500,12000,300),.05*R.random(),R.uniform(-.8,.8))
put(fx,LAND,slide(150,62,.17),.42); put(fx,LAND,puffn(.40,250,2600,13),.17)
for i,m in enumerate([72,76,79]): put(fx,LAND+.05+i*.06,mar(m,.5),.09,-.3+i*.3)
for i,m in enumerate([96,100,103]): put(fx,WINK+i*.035,bell(m,1.3),.06,.25)

# --- voice: a touch of room, music ducks under it ---
x,sr=sf.read(sys.argv[1]); x=x if x.ndim==1 else x.mean(1); assert sr==SR; x=filt(x,85); x=x/np.abs(x).max()*.82
voice=np.zeros(n+SR); i=int(V0*SR); voice[i:i+len(x)]=x[:n+SR-i]; ir=R.normal(size=(int(.28*SR),2))*np.exp(-T(.28)*17)[:,None]; ir=np.stack([filt(ir[:,c],350,5200) for c in (0,1)],1); ir/=np.sqrt((ir**2).sum(0))
room=np.stack([fftconvolve(voice,ir[:,c])[:n] for c in (0,1)],1); voice=voice[:n]
env=np.convolve(np.abs(voice),np.ones(int(.05*SR))/int(.05*SR),'same'); env=sosfilt(butter(1,5,'lp',fs=SR,output='sos'),np.minimum(1,env*9)); duck=1-.80*np.clip(env,0,1)
wet=np.stack([fftconvolve(music[:,c]+fx[:,c]*.5,ir[:,c])[:n] for c in (0,1)],1)
mix=voice[:,None]*1.0+room*.055+(music*.76*duck[:,None])+fx*(.85*(1-.48*np.clip(env,0,1)))[:,None]+wet*.09*duck[:,None]
end=np.ones(n); k=int(.55*SR); end[-k:]=np.cos(np.linspace(0,np.pi/2,k))**1.5; mix*=end[:,None]; mix=np.tanh(mix*1.05)/1.05
db=lambda a:20*np.log10(np.sqrt((a**2).mean())+1e-9); a,b=int(v(.1)*SR),int(v(4.2)*SR)
print(f'during speech: voice {db(voice[a:b]):.1f} dB, music {db((music*.76*duck[:,None])[a:b]):.1f} dB, effects {db((fx*(.85*(1-.48*np.clip(env,0,1)))[:,None])[a:b]):.1f} dB; peak {np.abs(mix).max():.2f}')
sf.write(sys.argv[2],mix.astype(np.float32),SR,subtype='FLOAT')
