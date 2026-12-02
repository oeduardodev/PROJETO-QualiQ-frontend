import { TestBed } from '@angular/core/testing';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import type { Profile } from '@core/models/database';
import { ProfileRepository } from '@core/data-access/profile.repository';
import { SupabaseService } from '@core/supabase/supabase.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';

function session(id: string, token: string): Session {
  return { user: { id }, access_token: token } as unknown as Session;
}

function profile(id: string): Profile {
  return {
    id,
    establishment_id: 'establishment-1',
    role: 'admin',
    is_active: true,
  } as Profile;
}

describe('AuthService browser tab resume', () => {
  let emitAuthChange: (event: AuthChangeEvent, value: Session | null) => void;
  let findById: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    findById = vi.fn((id: string) => Promise.resolve(profile(id)));
    const client = {
      auth: {
        onAuthStateChange(callback: typeof emitAuthChange) {
          emitAuthChange = callback;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        },
        getSession: () =>
          Promise.resolve({ data: { session: session('user-1', 'original') }, error: null }),
      },
      from(table: string) {
        if (table === 'establishments') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: () => Promise.resolve({ data: { status: 'active' } }) }),
            }),
          };
        }
        return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: [] }) }) }) };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: ProfileRepository, useValue: { findById } },
        { provide: SupabaseService, useValue: { client } },
      ],
    });
  });

  it('keeps the current screen mounted when the same user is confirmed again', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.initialize();
    const currentProfile = auth.profile();
    expect(auth.loading()).toBe(false);

    const refreshed = session('user-1', 'refreshed');
    emitAuthChange('SIGNED_IN', refreshed);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(auth.loading()).toBe(false);
    expect(auth.session()).toBe(refreshed);
    expect(auth.profile()).toBe(currentProfile);
    expect(findById).toHaveBeenCalledTimes(1);
  });

  it('loads the profile when a different user signs in', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.initialize();

    emitAuthChange('SIGNED_IN', session('user-2', 'new-user'));
    await vi.waitFor(() => expect(auth.profile()?.id).toBe('user-2'));

    expect(auth.loading()).toBe(false);
    expect(findById).toHaveBeenCalledTimes(2);
  });

  it('clears the current session when the user signs out in another tab', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.initialize();

    emitAuthChange('SIGNED_OUT', null);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(auth.session()).toBeNull();
    expect(auth.profile()).toBeNull();
    expect(auth.loading()).toBe(false);
  });
});
