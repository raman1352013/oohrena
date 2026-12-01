import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function AuthShell({
  title,
  sub,
  children,
  footer,
  wide,
}: {
  title: string;
  /** Only for a result the user must read (e.g. "check your email"), never for instructions. */
  sub?: string | undefined;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className="min-h-[calc(100vh-3.5rem)] px-4 py-10 md:py-16 flex justify-center">
      <div className={cn("w-full", wide ? "max-w-xl" : "max-w-md")}>
        <section className="bg-card border border-line rounded-xl p-6 md:p-8">
          <h1 className="text-[20px] font-semibold text-ink mb-6">{title}</h1>
          {sub && <p className="text-[13px] text-mute -mt-4 mb-6">{sub}</p>}
          {children}
        </section>
        {footer && <div className="text-[13px] text-mute text-center mt-5">{footer}</div>}
      </div>
    </main>
  );
}

export function Field({
  id,
  label,
  error,
  className,
  type,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  error?: string | undefined;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-[13px] text-ink">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          name={id}
          type={resolvedType}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className={cn("h-11 bg-card", isPassword && "pr-10", error && "border-destructive")}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-mute hover:text-ink transition-colors"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} className="text-[12px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/5 text-destructive text-[13px] px-3 py-2.5 mb-4"
    >
      {message}
    </div>
  );
}
