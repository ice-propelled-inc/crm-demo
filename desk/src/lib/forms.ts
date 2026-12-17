/* Form rules (zod) shared by the desk forms (react-hook-form). */
import { z } from 'zod';

export const required = z.string().trim().min(1);
export const email = z.string().trim().toLowerCase().pipe(z.email());
export const emailForm = z.object({ email });
