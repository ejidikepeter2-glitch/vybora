import type {HTMLAttributes} from "react";
type Currency="ecoin"|"egold";
export default function CurrencyCoin({currency,size="md",className=""}:{currency:Currency;size?:"sm"|"md"|"lg"|"xl";className?:string}){
 const label=currency==="ecoin"?"Ecoin":"Egold";
 return <span aria-label={label} title={label} className={`vy-currency-coin vy-currency-coin-${currency} vy-currency-coin-${size} ${className}`.trim()} role="img">{currency==="ecoin"?"E":"G"}</span>;
}
