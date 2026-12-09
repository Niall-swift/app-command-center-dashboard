/**
 * Valida dígito verificador de CPF (11 dígitos) ou CNPJ (14 dígitos).
 */
export function isValidCpfOrCnpj(value: string): boolean {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 11) {
    if (/^(\d)\1{10}$/.test(digits)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
    let check1 = (sum * 10) % 11;
    if (check1 === 10) check1 = 0;
    if (check1 !== Number(digits[9])) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
    let check2 = (sum * 10) % 11;
    if (check2 === 10) check2 = 0;
    return check2 === Number(digits[10]);
  }
  if (digits.length === 14) {
    if (/^(\d)\1{13}$/.test(digits)) return false;
    const calcDigit = (base: string, weights: number[]) => {
      const total = base
        .split('')
        .reduce((acc, ch, idx) => acc + Number(ch) * weights[idx], 0);
      const rem = total % 11;
      return rem < 2 ? 0 : 11 - rem;
    };
    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const d1 = calcDigit(digits.slice(0, 12), w1);
    const d2 = calcDigit(digits.slice(0, 13), w2);
    return d1 === Number(digits[12]) && d2 === Number(digits[13]);
  }
  return false;
}

/**
 * Garante que `endereco_cobranca_numero` receba somente dígitos (coluna inteira no ISPFY),
 * preservando "S/N" ou complementos mistos (ex: "120 Casa B") em `endereco_cobranca_complemento`.
 */
export function sanitizeIspfyNumero(
  numeroRaw?: string,
  complementoRaw?: string
): { numero?: string; complemento?: string } {
  const numStr = String(numeroRaw || '').trim();
  const compStr = String(complementoRaw || '').trim();

  if (!numStr) {
    return { complemento: compStr || undefined };
  }

  if (/^\d+$/.test(numStr)) {
    return { numero: numStr, complemento: compStr || undefined };
  }

  const digitsMatch = numStr.match(/\d+/);
  const digits = digitsMatch?.[0];
  const extraPart = numStr.replace(digits || '', '').trim();
  const mergedComp = [compStr, digits && extraPart ? `${extraPart}` : numStr]
    .filter(Boolean)
    .join(' • ');

  return {
    ...(digits ? { numero: digits } : {}),
    ...(mergedComp ? { complemento: mergedComp } : {}),
  };
}
