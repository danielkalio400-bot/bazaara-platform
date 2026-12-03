import { connection } from 'next/server';
import { SearchExperience } from '../components/SearchExperience';

export default async function Home() {
  // Keep the live search preview out of long-lived shared HTML caches.
  await connection();
  return <SearchExperience />;
}
