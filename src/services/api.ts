import type { SupabaseClient } from '@supabase/supabase-js';
import { CustomerReview, CustomerUser, PublicReviewsResponse } from '../types/account';
import { ReviewRow } from '../lib/dbTypes';
import { requireSupabase, supabase } from '../lib/supabase';

function toCustomerUser(user: any, profile?: any): CustomerUser {
  return {
    id: user.id,
    name: profile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || 'Customer',
    email: user.email || '',
    role: (user.app_metadata?.role as any) || 'customer',
    createdAt: user.created_at,
  };
}

export async function registerCustomer(payload: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<CustomerUser> {
  if (!supabase) throw new Error('Supabase is not configured.');

  if (payload.password !== payload.confirmPassword) {
    throw new Error('Password and password confirmation do not match.');
  }

  const { data, error } = await supabase.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: {
      data: {
        full_name: payload.name.trim(),
      },
    },
  });

  if (error) throw error;
  if (!data.user) throw new Error('Account creation failed.');

  // If email confirmation is required, the session will be null.
  if (!data.session) {
    throw new Error('Account created! Please check your email to confirm your account before signing in.');
  }

  return toCustomerUser(data.user);
}

export async function loginCustomer(payload: {
  email: string;
  password: string;
}): Promise<CustomerUser> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: payload.email,
    password: payload.password,
  });

  if (error) throw error;
  if (!data.user) throw new Error('Sign in failed.');

  return toCustomerUser(data.user);
}

export async function logoutCustomer(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function updateCustomerProfile(name: string): Promise<CustomerUser> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('You must be signed in to update your profile.');

  // 1. Update auth metadata (for the session)
  const { error: authError } = await supabase.auth.updateUser({
    data: { full_name: name.trim() },
  });
  if (authError) throw authError;

  // 2. Update the public.profiles table (for RLS and other queries)
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .update({ full_name: name.trim() })
    .eq('id', user.id)
    .select()
    .single();

  if (profileError) throw profileError;

  return toCustomerUser(user, profile);
}

export async function changeCustomerPassword(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ message: string }> {
  if (!supabase) throw new Error('Supabase is not configured.');

  if (payload.newPassword !== payload.confirmPassword) {
    throw new Error('New password and confirmation do not match.');
  }

  const { error } = await supabase.auth.updateUser({
    password: payload.newPassword,
  });

  if (error) throw error;

  return { message: 'Your password has been updated securely.' };
}

export async function requestPasswordReset(
  email: string,
): Promise<{ emailDeliveryConfigured: boolean; message: string }> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });

  if (error) throw error;

  return {
    emailDeliveryConfigured: true,
    message: 'If an account exists for this email, you will receive a password reset link shortly.',
  };
}

// -----------------------------------------------------------------------------
// Customer reviews
// -----------------------------------------------------------------------------
// Reviews are read and written directly from Supabase (public.reviews). The
// database RLS enforces the rules: everyone may read published reviews, and a
// signed-in customer may insert/update/delete only their own review. New
// reviews are published immediately ('approved'); admins delete or block
// spammers after the fact (migration 006).

function toCustomerReview(row: ReviewRow): CustomerReview {
  return {
    id: row.id,
    userId: row.user_id ?? row.legacy_author_id ?? '',
    authorName: row.author_name,
    rating: row.rating,
    productId: row.product_id,
    productName: row.product_name,
    comment: row.comment,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Turns a raw PostgREST/RPC error into a message the customer can understand.
 * In particular, a rejected insert (RLS) means the review could not be
 * published — typically because the account is blocked or the 006 migration
 * has not been applied yet.
 */
function reviewErrorMessage(error: unknown): string {
  const message =
    typeof (error as { message?: unknown })?.message === 'string'
      ? (error as { message: string }).message
      : '';
  if (/row-level security|row level security/i.test(message)) {
    return 'Your review could not be published. Please try again later or contact the bakery.';
  }
  return message || 'Unable to submit your review.';
}

/**
 * Refuses the action when the signed-in customer has been blocked by an admin
 * (anti-spam). Tolerates a missing column so the app still works before the
 * 006 migration is applied.
 */
async function assertNotBlocked(client: SupabaseClient, userId: string): Promise<void> {
  const { data } = await client
    .from('profiles')
    .select('is_blocked')
    .eq('id', userId)
    .maybeSingle();
  if (data && (data as { is_blocked?: boolean }).is_blocked) {
    throw new Error('Your account is not allowed to publish reviews. Please contact the bakery.');
  }
}

/**
 * Resolves a menu slug (as sent by the review form) to the matching product row
 * so the review keeps a real foreign key and a human-readable name snapshot.
 * Returns nulls when the product cannot be found (the column is nullable).
 */
async function resolveReviewProduct(
  client: SupabaseClient,
  slug: string | null,
): Promise<{ id: string | null; name: string | null }> {
  if (!slug) return { id: null, name: null };
  const { data } = await client
    .from('products')
    .select('id, name')
    .eq('slug', slug)
    .maybeSingle();
  return data
    ? { id: data.id as string, name: data.name as string }
    : { id: null, name: null };
}

export async function fetchApprovedReviews(): Promise<PublicReviewsResponse> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('reviews')
    .select('*')
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  const reviews = (data as ReviewRow[]).map(toCustomerReview);
  const approvedCount = reviews.length;
  const averageRating =
    approvedCount > 0
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / approvedCount
      : null;

  return { reviews, stats: { approvedCount, averageRating } };
}

export async function fetchMyReviews(): Promise<CustomerReview[]> {
  if (!supabase) return [];
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ReviewRow[]).map(toCustomerReview);
}

export async function createReview(payload: {
  rating: number;
  productId: string | null;
  comment: string;
}): Promise<CustomerReview> {
  const client = requireSupabase();
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('You must be signed in to submit a review.');

  await assertNotBlocked(client, user.id);

  const authorName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email ||
    'Customer';
  const product = await resolveReviewProduct(client, payload.productId);

  // Reviews are published immediately: inserted directly as 'approved' so they
  // appear on the website at once (see migration 006). Admins delete or block
  // after the fact instead of pre-moderating.
  const { data, error } = await client
    .from('reviews')
    .insert({
      user_id: user.id,
      author_name: authorName,
      rating: payload.rating,
      product_id: product.id,
      product_name: product.name,
      comment: payload.comment,
      status: 'approved',
    })
    .select('*')
    .single();

  if (error) throw new Error(reviewErrorMessage(error));
  return toCustomerReview(data as ReviewRow);
}

export async function updateReview(
  reviewId: string,
  payload: {
    rating: number;
    productId: string | null;
    comment: string;
  },
): Promise<CustomerReview> {
  const client = requireSupabase();
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('You must be signed in to update a review.');

  await assertNotBlocked(client, user.id);

  const product = await resolveReviewProduct(client, payload.productId);

  // An edit keeps the review published (status 'approved'); blocked customers
  // are rejected by RLS.
  const { data, error } = await client
    .from('reviews')
    .update({
      rating: payload.rating,
      product_id: product.id,
      product_name: product.name,
      comment: payload.comment,
      status: 'approved',
      moderated_by: null,
      moderated_at: null,
    })
    .eq('id', reviewId)
    .select('*')
    .single();

  if (error) throw new Error(reviewErrorMessage(error));
  return toCustomerReview(data as ReviewRow);
}

export async function deleteReview(reviewId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('reviews').delete().eq('id', reviewId);
  if (error) throw new Error(reviewErrorMessage(error));
}
