import MeetingExperience from "../../components/MeetingExperience";
export default async function MeetingPage({params}:{params:Promise<{code:string}>}){const {code}=await params;return <MeetingExperience initialCode={code}/>;}
