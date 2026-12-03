'use client';
import {usePathname} from 'next/navigation';
import Hub from '../../../packages/smart-ui/src/hub';
import type {ComponentProps} from 'react';
export default function BazaaraHub(props:ComponentProps<typeof Hub>){return usePathname()==='/'?null:<Hub {...props}/>;}
