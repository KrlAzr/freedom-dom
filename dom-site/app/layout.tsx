import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={icons:{icon:[{url:'/favicon.ico',sizes:'16x16 32x32 48x48'},{url:'/favicon.svg?v=freedom',type:'image/svg+xml',sizes:'any'}]},title:'FreeDom · Meet Dom',description:'A short conversation. A profile ready for your review.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
