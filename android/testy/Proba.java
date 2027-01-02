package pl.fbcontrol.muzyka;
import org.json.*; import java.io.*;
/** Sterowanie z testu: wiersze JSON na wejściu i wyjściu. */
public class Proba {
  static Sterownik st; static Razem rz; static synchronized void pisz(JSONObject o){ System.out.println(o); System.out.flush(); }
  static JSONObject J(String k,Object v){ try{ return new JSONObject().put(k,v);}catch(Exception e){throw new RuntimeException(e);} }
  public static void main(String[] a) throws Exception {
    if(System.getProperty("samsung")!=null){ RzutSamsung.PORT=Integer.getInteger("samsung"); RzutSamsung.PORT_POBUDKI=19009; Szukaj.PORT_SSDP=11900; }
    if(System.getProperty("lacznik")!=null) RzutSamsung.SERWER=System.getProperty("lacznik");
    Awaria.gdzie=new Awaria.Zapis(){ public void zapisz(String o,boolean z){ pisz(J("awaria",o)); } }; Awaria.pilnuj(Thread.currentThread());
    if(a.length>0&&a[0].equals("szukaj")){ Szukaj.PORT=Integer.parseInt(a[1]); new Szukaj().szukaj(1500,new Szukaj.Znaleziono(){public void tv(Szukaj.Tv t){System.out.println(t);}}); System.exit(0);}
    BufferedReader r=new BufferedReader(new InputStreamReader(System.in,"UTF-8")); String l;
    while((l=r.readLine())!=null){ JSONObject o=new JSONObject(l); String c=o.optString("cmd");
      if(c.equals("polacz")){ final Object sesja=o.opt("sesja"); final String nowy=o.optString("nowy",null);
        st=new Sterownik(o.getString("name"),new Sterownik.Wyjscie(){
          public void doStrony(JSONObject x){ pisz(J("strona",x)); }
          public void zmiana(){ try{ pisz(J("ekran",new JSONObject().put("tytul",st.tytul()).put("kto",st.wykonawca()).put("gra",st.gra()).put("laczy",st.laczy()).put("poz",st.pozycja()).put("dl",st.dlugosc()).put("glos",st.glos()).put("img",String.valueOf(st.okladka())))); }catch(Exception e){} }
          public void koniec(boolean n,String p){ try{ pisz(J("koniec",new JSONObject().put("user",n).put("r",String.valueOf(p)))); }catch(Exception e){} }
          public String[] nowyAdres(){ pisz(J("log","pytam o nowy adres")); return nowy==null?null:nowy.split(":"); }
          public void log(String s){ pisz(J("log",s)); }
          public void info(String s){ pisz(J("info",s)); } });
        st.start(o.getString("ip"),o.getInt("port"),o.optString("id"),sesja instanceof String?(String)sesja:null,o.optLong("max",60000)); }
      else if(c.equals("razem")){ Razem.petla=true; rz=new Razem(new Razem.Sluchacz(){ public void razem(JSONObject x){ pisz(J("strona",x)); } public void log(String s){ pisz(J("log",s)); } }); }
      else if(c.equals("strona")){ JSONObject x=o.getJSONObject("o"); if(x.optString("t").equals("razem")){ if(rz!=null) rz.odStrony(x); } else if(x.optString("t").equals("czesc")||x.optString("t").equals("stan")) pisz(J("strona",(st==null?J("t","stan").put("on",false):st.stan()).put("v",System.getProperty("wer","2.3")))); else if(st!=null) st.odStrony(x); }
      else if(c.equals("klucz")) RzutSamsung.KLUCZ=o.has("r")?new String[]{o.getString("r"),o.getString("k")}:null;
      else if(c.equals("zerwij")) st.rzut().zerwij(); else if(c.equals("obudz")) st.rzut().obudz(); else if(c.equals("przywolaj")) st.rzut().przywolaj(); else if(c.equals("porzuc")) st.rzut().porzuc();
      else if(c.equals("sesja")) pisz(J("sesja",String.valueOf(st.rzut().sesja())));
      else if(c.equals("nast")) st.nastepny(); else if(c.equals("poprz")) st.poprzedni(); else if(c.equals("przelacz")) st.przelacz(); else if(c.equals("glos")) st.ustawGlos(o.getDouble("v")); else if(c.equals("przewin")) st.przewin(o.getDouble("v"));
    } System.exit(0);
  } }
