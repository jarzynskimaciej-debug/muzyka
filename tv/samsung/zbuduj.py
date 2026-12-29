#!/usr/bin/env python3
"""Buduje i podpisuje aplikację na telewizor Samsung: Muzyka.wgt.

  python3 zbuduj.py <folder z certyfikatami Tizen> <folder z kluczem autora>

Podpisy według W3C „XML Digital Signatures for Widgets”: autora (własny klucz) i dystrybutora (publiczny, jawny klucz testowy z Tizen Studio –
telewizor w trybie dewelopera taki przyjmuje). Pliki Tizen Studio należą do Samsunga i nie leżą w tym repozytorium:
  tizen-developer-ca.cer, tizen-developer-ca-privatekey.pem, tizen-distributor-signer-public-legacy.p12
Klucz autora (autor-tv.p12) też nie. Gdy zginie: skrypt robi nowy, a starą aplikację trzeba na telewizorze odinstalować.
"""
import base64, datetime, hashlib, io, os, sys, zipfile
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
from lxml import etree

TU = os.path.dirname(os.path.abspath(__file__))
PLIKI = ['config.xml', 'icon.png', 'index.html', 'start.js', 'aplikacja.js', 'wyglad.css', 'ikona.png']
HASLO_CA = b'tizencertificatefordevelopercaroqkfwk'      # jawne, zapisane w narzędziach Tizen
HASLO_DYSTR = b'tizenpkcs12passfordsigner'               # jawne, jak wyżej
DS = 'http://www.w3.org/2000/09/xmldsig#'


def autor(certy, klucze):
    plik = os.path.join(klucze, 'autor-tv.p12')
    if not os.path.exists(plik):
        with open(os.path.join(certy, 'tizen-developer-ca-privatekey.pem'), 'rb') as f:
            ca_klucz = serialization.load_pem_private_key(f.read(), HASLO_CA)
        with open(os.path.join(certy, 'tizen-developer-ca.cer'), 'rb') as f:
            t = f.read()
            ca = x509.load_pem_x509_certificate(t) if b'BEGIN' in t else x509.load_der_x509_certificate(t)
        k = rsa.generate_private_key(65537, 2048)
        nazwa = x509.Name([x509.NameAttribute(NameOID.COUNTRY_NAME, 'PL'), x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'FB Control'), x509.NameAttribute(NameOID.COMMON_NAME, 'FB Control')])
        c = (x509.CertificateBuilder().subject_name(nazwa).issuer_name(ca.subject).public_key(k.public_key()).serial_number(x509.random_serial_number())
             .not_valid_before(datetime.datetime(2026, 12, 1)).not_valid_after(ca.not_valid_after_utc.replace(tzinfo=None))
             .add_extension(x509.BasicConstraints(False, None), True)
             .add_extension(x509.KeyUsage(True, False, True, False, False, False, False, False, False), True)
             .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.CLIENT_AUTH, ExtendedKeyUsageOID.EMAIL_PROTECTION]), False)
             .add_extension(x509.SubjectKeyIdentifier.from_public_key(k.public_key()), False)
             .sign(ca_klucz, hashes.SHA256()))
        with open(plik, 'wb') as f:
            f.write(pkcs12.serialize_key_and_certificates(b'fbcontrol', k, c, [ca], serialization.NoEncryption()))
        os.chmod(plik, 0o600)
    with open(plik, 'rb') as f:
        return pkcs12.load_key_and_certificates(f.read(), None)


def dystrybutor(certy):
    with open(os.path.join(certy, os.environ.get('DYSTR', 'tizen-distributor-signer-public-legacy.p12')), 'rb') as f:
        return pkcs12.load_key_and_certificates(f.read(), HASLO_DYSTR)


def b64(b):
    t = base64.b64encode(b).decode()
    return '\n'.join(t[i:i + 76] for i in range(0, len(t), 76))


def kanon(tekst):
    """Postać kanoniczna elementu wyjętego z podpisu. Osobno wczytany, bo lxml źle zapisuje wycinek większego dokumentu."""
    i = tekst.index('>') if ' ' not in tekst[:tekst.index('>')] else tekst.index(' ')
    return etree.tostring(etree.fromstring(tekst[:i] + f' xmlns="{DS}"' + tekst[i:]), method='c14n')


def podpisz(ident, rola, pliki, klucz):
    k, cert, reszta = klucz
    wlasc = (f'<Object Id="prop"><SignatureProperties xmlns:dsp="http://www.w3.org/2009/xmldsig-properties">'
             f'<SignatureProperty Id="profile" Target="#{ident}"><dsp:Profile URI="http://www.w3.org/ns/widgets-digsig#profile"></dsp:Profile></SignatureProperty>'
             f'<SignatureProperty Id="role" Target="#{ident}"><dsp:Role URI="http://www.w3.org/ns/widgets-digsig#role-{rola}"></dsp:Role></SignatureProperty>'
             f'<SignatureProperty Id="identifier" Target="#{ident}"><dsp:Identifier></dsp:Identifier></SignatureProperty></SignatureProperties></Object>')
    ref = lambda uri, skrot, trans='': (f'<Reference URI="{uri}">\n{trans}<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha512"></DigestMethod>\n'
                                        f'<DigestValue>{b64(skrot)}</DigestValue>\n</Reference>\n')
    skrot = hashlib.sha512(kanon(wlasc)).digest()
    odn = ''.join(ref(n, hashlib.sha512(d).digest()) for n, d in pliki)
    odn += ref('#prop', skrot, '<Transforms>\n<Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></Transform>\n</Transforms>\n')
    info = ('<SignedInfo>\n<CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></CanonicalizationMethod>\n'
            '<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha512"></SignatureMethod>\n' + odn + '</SignedInfo>')
    podpis = k.sign(kanon(info), padding.PKCS1v15(), hashes.SHA512())
    certy = ''.join(f'<X509Certificate>\n{b64(c.public_bytes(serialization.Encoding.DER))}\n</X509Certificate>\n' for c in [cert] + list(reszta))
    x = (f'<Signature xmlns="{DS}" Id="{ident}">\n{info}\n<SignatureValue>\n{b64(podpis)}\n</SignatureValue>\n<KeyInfo>\n<X509Data>\n{certy}</X509Data>\n</KeyInfo>\n{wlasc}\n</Signature>\n').encode()
    sprawdz(x, dict(pliki), cert)
    return x


def sprawdz(x, pliki, cert):
    """Czyta gotowy podpis od nowa. Skróty plików liczymy sami, a zapis podpisu (bez plików) sprawdza niezależna biblioteka xmlsec."""
    r = etree.fromstring(x); ns = {'d': DS}
    odn = {o.get('URI'): base64.b64decode(o.findtext('d:DigestValue', namespaces=ns)) for o in r.find('d:SignedInfo', ns).findall('d:Reference', ns)}
    assert set(odn) == set(pliki) | {'#prop'}
    for n, d in pliki.items():
        assert odn[n] == hashlib.sha512(d).digest(), n
    if not pliki:
        import xmlsec
        s = xmlsec.SignatureContext(); s.key = xmlsec.Key.from_memory(cert.public_bytes(serialization.Encoding.PEM), xmlsec.KeyFormat.CERT_PEM, None)
        s.register_id(r.find('d:Object', ns), 'Id'); s.verify(r)


def png(bok):
    from PIL import Image
    b = io.BytesIO(); Image.open(os.path.join(TU, 'ikona.png')).convert('RGB').resize((bok, bok), Image.LANCZOS).save(b, 'PNG'); return b.getvalue()


if __name__ == '__main__':
    certy, klucze = sys.argv[1:3]
    pliki = [(n, png(512) if n == 'icon.png' else open(os.path.join(TU, n), 'rb').read()) for n in PLIKI]
    ja, oni = autor(certy, klucze), dystrybutor(certy)
    podpisz('AuthorSignature', 'author', [], ja); podpisz('DistributorSignature', 'distributor', [], oni)      # próba na sucho dla xmlsec
    a = podpisz('AuthorSignature', 'author', pliki, ja)
    pliki = [('author-signature.xml', a)] + pliki
    d = podpisz('DistributorSignature', 'distributor', pliki, oni)
    cel = os.path.join(TU, 'Muzyka.wgt')
    with zipfile.ZipFile(cel, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, t in [('signature1.xml', d)] + pliki:
            i = zipfile.ZipInfo(n, (2026, 12, 29, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.external_attr = 0o644 << 16
            z.writestr(i, t)
    print(cel, os.path.getsize(cel))
