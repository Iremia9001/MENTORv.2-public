import { z } from "zod"

export const loginSchema = z.object({
  email: z
    .string()
    .min(5, "Email must be at least 5 characters")
    .max(254, "Email must be at most 254 characters")
    .email("Please enter a valid email address"),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(20, "Password must be at most 20 characters")
    .refine(
      (pwd) => /[A-Z]/.test(pwd),
      "Password must contain at least one uppercase letter"
    )
    .refine(
      (pwd) => /[a-z]/.test(pwd),
      "Password must contain at least one lowercase letter"
    )
    .refine(
      (pwd) => /[0-9]/.test(pwd),
      "Password must contain at least one number"
    )
    .refine(
      (pwd) => /[^A-Za-z0-9]/.test(pwd),
      "Password must contain at least one special character"
    ),
  rememberMe: z.boolean().optional(),
})

export const signupSchema = z
  .object({
    email: z
      .string()
      .min(5, "Email must be at least 5 characters")
      .max(254, "Email must be at most 254 characters")
      .email("Please enter a valid email address"),
    password: z
      .string()
      .min(12, "Password must be at least 12 characters")
      .max(20, "Password must be at most 20 characters")
      .refine(
        (pwd) => /[A-Z]/.test(pwd),
        "Password must contain at least one uppercase letter"
      )
      .refine(
        (pwd) => /[a-z]/.test(pwd),
        "Password must contain at least one lowercase letter"
      )
      .refine(
        (pwd) => /[0-9]/.test(pwd),
        "Password must contain at least one number"
      )
      .refine(
        (pwd) => /[^A-Za-z0-9]/.test(pwd),
        "Password must contain at least one special character"
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .min(5, "Please enter a valid email (at least 5 characters)")
    .email("Please enter a valid email address"),
})

export type LoginFormData = z.infer<typeof loginSchema>
export type SignupFormData = z.infer<typeof signupSchema>
export type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>

