import type { ReactNode } from "react";
import { cloneElement, isValidElement, useEffect, useId } from "react";
import { X } from "lucide-react";

/**
 * Modal mínimo, sem dependências de Radix — usado para Nova nota, Novo alerta,
 * Editar alvo, Mensagem rápida e Preview da app. UI apenas: o submit fecha o modal.
 */
export function SimpleModal({
  open,
  onClose,
  title,
  description,
  children,
  width = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  width?: "sm" | "md" | "lg";
}) {
  useEffect(() => {
    if (!open) return;
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl" } as const;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Fechar"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${widths[width]} overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-2xl`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h3 className="font-serif text-xl text-foreground">{title}</h3>
            {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="max-h-[calc(100dvh-9rem)] overflow-y-auto px-5 py-5 has-[.acoes-modal]:pb-0 sm:max-h-[75vh] sm:px-6">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ModalActions({ children }: { children: ReactNode }) {
  return (
    // Fica presa ao fundo da caixa: em formulários longos os botões estão sempre à vista.
    <div className="acoes-modal sticky bottom-0 z-10 -mx-5 mt-5 flex items-center justify-end gap-2 border-t border-border bg-surface-raised px-5 py-4 sm:-mx-6 sm:px-6">
      {children}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = "button",
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-border bg-background px-4 py-2 text-xs font-medium text-foreground hover:bg-accent"
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  onEditar,
  children,
}: {
  label: string;
  hint?: string;
  /** Erro deste campo: fica por baixo, a vermelho, e o campo é marcado como inválido. */
  error?: string;
  /** Chamado quando a pessoa mexe no campo (para limpar o erro). */
  onEditar?: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const filho =
    error && isValidElement<{ "aria-invalid"?: boolean; "aria-describedby"?: string }>(children)
      ? cloneElement(children, { "aria-invalid": true, "aria-describedby": id })
      : children;
  return (
    <label
      className={`block ${error ? CAMPO_COM_ERRO : ""}`}
      data-erro-campo={error ? "true" : undefined}
      onChangeCapture={error ? onEditar : undefined}
      onInputCapture={error ? onEditar : undefined}
    >
      <div
        className={`mb-1 text-[11px] font-medium uppercase tracking-wider ${error ? "text-state-alert" : "text-muted-foreground"}`}
      >
        {label}
      </div>
      {filho}
      {error ? (
        <ErroCampo id={id} texto={error} />
      ) : (
        hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
      )}
    </label>
  );
}

/** Borda vermelha nos campos dentro de um elemento com erro. */
export const CAMPO_COM_ERRO =
  "[&_input]:border-state-alert [&_select]:border-state-alert [&_textarea]:border-state-alert [&_input:focus]:border-state-alert [&_select:focus]:border-state-alert [&_textarea:focus]:border-state-alert";

/** Para campos sem <Field> (só com placeholder): borda vermelha e erro por baixo. */
export function ComErro({
  error,
  onEditar,
  children,
  className = "",
}: {
  error?: string;
  onEditar?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const filho =
    error && isValidElement<{ "aria-invalid"?: boolean; "aria-describedby"?: string }>(children)
      ? cloneElement(children, { "aria-invalid": true, "aria-describedby": id })
      : children;
  return (
    <div
      className={`${className} ${error ? CAMPO_COM_ERRO : ""}`}
      data-erro-campo={error ? "true" : undefined}
      onChangeCapture={error ? onEditar : undefined}
      onInputCapture={error ? onEditar : undefined}
    >
      {filho}
      <ErroCampo id={id} texto={error} />
    </div>
  );
}

/** Texto do erro de um campo, logo por baixo dele. */
export function ErroCampo({ texto, id }: { texto?: string; id?: string }) {
  if (!texto) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs normal-case tracking-normal text-state-alert">
      {texto}
    </p>
  );
}

export const inputClass =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground/40 focus:outline-none";
export const textareaClass = inputClass + " min-h-[100px] resize-y leading-relaxed";
