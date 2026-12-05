import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'FreeDom · Meet Dom',description:'A short conversation. A profile ready for your review.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
