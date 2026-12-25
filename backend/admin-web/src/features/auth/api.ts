import { useMutation, useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import type { Credentials, LoginOptions, Operator } from './dto';

export const operatorKey = ['operator'];

export const useOperator = () =>
  useQuery({ queryKey: operatorKey, queryFn: ({ signal }) => request<Operator>('GET', '/me', { signal }) });

export const useLoginOptions = () =>
  useQuery({
    queryKey: ['login-options'],
    queryFn: ({ signal }) => request<LoginOptions>('GET', '/login', { signal }),
    staleTime: Infinity,
  });

export const useLogin = () =>
  useMutation({ mutationFn: (body: Credentials) => request('POST', '/login', { body }), meta: { signIn: true } });

export const useLogout = () => useMutation({ mutationFn: () => request('POST', '/logout') });
