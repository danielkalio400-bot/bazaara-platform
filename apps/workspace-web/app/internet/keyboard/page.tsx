import type {Metadata} from 'next';
import KeyboardApp from '../../../components/KeyboardApp';
export const metadata:Metadata={title:'BBoard · Bazaara',description:'Your Bazaara keyboard studio, writing assistant and floating keyboard.'};
export default function Page(){return <KeyboardApp/>;}
