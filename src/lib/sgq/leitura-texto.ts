/** Keeps PDF line breaks and Excel source coordinates without evaluating content. */
export function textoPagina(items:readonly {str?:string;hasEOL?:boolean}[]):string {
 return items.filter(x=>typeof x.str==='string').map(x=>`${x.str??''}${x.hasEOL?'\n':' '}`).join('').trim();
}