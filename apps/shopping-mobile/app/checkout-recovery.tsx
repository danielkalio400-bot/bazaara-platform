import {useCallback,useState} from "react";
import {Text} from "react-native";
import {router,useFocusEffect} from "expo-router";
import {Button,Card,Field,Screen,SectionTitle,colors} from "@bazaara/mobile-ui";
import {publicApi} from "@/lib/api";
import {isSignedIn,signInWithBazId} from "@/lib/auth";
import {money} from "@/lib/types";

const path="/v1/shopping/checkout-recovery";
type Quote={id:string;currency:string;amountMinor:string;deliveryMinor:string;deliveryMode:string;
  address:{fullName?:string;street?:string;building?:string;district?:string;city?:string;region?:string};
  items:Array<{id:string;product:string;variant:string;quantity:number;lineMinor:string}>};
type Confirmation={code:string;token:string};

export default function CheckoutRecovery() {
  const [quotes,setQuotes]=useState<Quote[]>([]);
  const [signedIn,setSignedIn]=useState<boolean|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState("");
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
  const [code,setCode]=useState("");
  const load=useCallback(async ()=>{
    setBusy(true);setError("");
    try {
      const signed=await isSignedIn();
      setSignedIn(signed);
      setQuotes(signed?(await publicApi.get<{requests:Quote[]}>(path)).requests:[]);
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not load checkout requests.");}
    finally{setBusy(false);}
  },[]);
  useFocusEffect(useCallback(()=>{
    void load();
    return ()=>{setConfirmation(null);setCode("");setSelected("");};
  },[load]));
  async function change(action:"code"|"approve"|"decline",id:string) {
    setBusy(true);setError("");
    try {
      if(action==="code"){
        const challenge=await publicApi.post<Confirmation>(path+"/"+id+"/code",{});
        setSelected(id);setConfirmation(challenge);setCode("");
      }else if(action==="approve" && confirmation && selected===id){
        const result=await publicApi.post<{orderId:string}>(path+"/"+id+"/approve",{code,token:confirmation.token});
        router.replace({pathname:"/order/[id]",params:{id:result.orderId}});
      }else if(action==="decline"){
        await publicApi.post(path+"/"+id+"/decline",{});
        setConfirmation(null);setCode("");setSelected("");
        await load();
      }
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not process the request.");}
    finally{setBusy(false);}
  }
  return <Screen>
    <SectionTitle title="Checkout Recovery"/>
    {!!error && <Text accessibilityRole="alert" style={{color:colors.text}}>{error}</Text>}
    {signedIn===false && <Button label="Sign in with BazID" onPress={()=>{void signInWithBazId("/checkout-recovery").then(load).catch(cause=>setError(String(cause?.message??cause)));}}/>}
    {!busy && signedIn && !quotes.length && <Text style={{color:colors.text}}>No checkout requests are waiting for approval.</Text>}
    <Button label={busy?"Please wait…":"Refresh"} disabled={busy} onPress={()=>void load()}/>
    {quotes.map(quote=><Card key={quote.id}>
      <SectionTitle title="Review your order"/>
      {quote.items.map(item=><Text key={item.id} style={{color:colors.text}}>{item.quantity} × {item.product} · {item.variant} · {money(Number(item.lineMinor),quote.currency)}</Text>)}
      <Text style={{color:colors.text}}>{quote.deliveryMode==="PICKUP"?"Collection":"Delivery"} · {[quote.address.fullName,quote.address.building,quote.address.street,quote.address.district,quote.address.city,quote.address.region].filter(Boolean).join(", ")}</Text>
      <Text style={{color:colors.text}}>Delivery {money(Number(quote.deliveryMinor),quote.currency)}</Text>
      <Text style={{color:colors.text,fontWeight:"700"}}>Wallet total {money(Number(quote.amountMinor),quote.currency)}</Text>
      {confirmation && selected===quote.id && <>
        <Text style={{color:colors.text}}>Your one-time code is {confirmation.code}. Enter it here and keep it private.</Text>
        <Field label="Confirmation code" value={code} onChangeText={value=>setCode(value.replace(/\D/g,""))} keyboardType="number-pad" maxLength={4} secureTextEntry/>
        <Button label="Approve Wallet payment" disabled={busy||code.length!==4} onPress={()=>void change("approve",quote.id)}/>
      </>}
      <Button label={selected===quote.id?"Get a new code":"Get confirmation code"} disabled={busy} onPress={()=>void change("code",quote.id)}/>
      <Button label="Decline" disabled={busy} onPress={()=>void change("decline",quote.id)}/>
    </Card>)}
  </Screen>;
}
