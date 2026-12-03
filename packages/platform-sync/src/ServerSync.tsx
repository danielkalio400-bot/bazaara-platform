"use client";
import {useRouter} from 'next/navigation';import {useSyncReload} from './react';
/** Merge fresh Server Component data while preserving the existing client UI state. */
export default function ServerSync({topics}:{topics:string[]}){const router=useRouter();useSyncReload(()=>router.refresh(),topics);return null;}
