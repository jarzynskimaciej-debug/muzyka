import struct,sys
def rozbierz(b):
    flags=struct.unpack_from('<I',b,20)[0]; o=0x4c
    if flags&1: o+=2+struct.unpack_from('<H',b,o)[0]
    if flags&2: o+=struct.unpack_from('<I',b,o)[0]
    head=b[:o]; S=[]
    for bit in (4,8,16,32,64):
        if flags&bit: n=struct.unpack_from('<H',b,o)[0]; S.append([bit,b[o+2:o+2+2*n].decode('utf-16le')]); o+=2+2*n
    B=[]
    while True:
        n=struct.unpack_from('<I',b,o)[0]
        if n<4: tail=b[o:]; break
        B.append(b[o:o+n]); o+=n
    return head,S,B,tail
def zloz(h,S,B,t): return h+b''.join(struct.pack('<H',len(s))+s.encode('utf-16le') for _,s in S)+b''.join(B)+t
AUM=bytes.fromhex('55284c9f799f394ba8d0e1d42de1d5f3')
def aumid(blok,nowe):
    # zwraca blok z podmienionym identyfikatorem okna (właściwość nr 5)
    body=blok[8:]; out=b''; o=0; stare=None
    while True:
        n=struct.unpack_from('<I',body,o)[0]
        if n==0: out+=body[o:]; break
        st=body[o:o+n]
        if st[8:24]==AUM:
            v=st[:24]; q=24
            while True:
                m=struct.unpack_from('<I',st,q)[0]
                if m==0: v+=st[q:]; break
                e=st[q:q+m]
                if struct.unpack_from('<I',e,4)[0]==5:
                    c=struct.unpack_from('<I',e,13)[0]; stare=e[17:17+2*c].decode('utf-16le').rstrip('\0'); s=nowe if nowe is not None else stare
                    d=(s+'\0').encode('utf-16le'); d+=b'\0'*(-len(d)%4); e=e[4:13]+struct.pack('<I',len(s)+1)+d; e=struct.pack('<I',len(e)+4)+e
                v+=e; q+=m
            st=struct.pack('<I',len(v))+v[4:]
        out+=st; o+=n
    return struct.pack('<I',len(out)+8)+blok[4:8]+out,stare
b=open('stary.lnk','rb').read(); h,S,B,t=rozbierz(b)
i=[k for k,x in enumerate(B) if struct.unpack_from('<I',x,4)[0]==0xA0000009][0]
B2=list(B); B2[i],stare=aumid(B[i],None); assert zloz(h,S,B2,t)==b,'rozłożenie i złożenie musi dać ten sam plik'; print('złożenie zgodne, było:',stare)
for s in S:
    if s[0]==32: s[1]=' --profile-directory=Default --app=https://muzyka.fbcontrol.pl/?okno'
B2[i],_=aumid(B[i],'Chrome.muzyka.fbcontrol.pl_/'); n=zloz(h,S,B2,t); open('Muzyka.lnk','wb').write(n)
h,S,B,t=rozbierz(n); print(S); print(aumid(B[i],None)[1],[hex(struct.unpack_from('<I',x,4)[0]) for x in B],len(n))
