// Envia a lista como array (contrato atual) e expõe o total no header quando paginada.
export function enviarLista(res, resultado, mapear = (item) => item) {
  if (resultado.limite) {
    res.set('X-Total-Count', String(resultado.total));
    res.set('Access-Control-Expose-Headers', 'X-Total-Count');
  }
  res.json(resultado.itens.map(mapear));
}

export function lerBooleano(valor) {
  if (valor === true || valor === 'true') return true;
  if (valor === false || valor === 'false') return false;
  return undefined;
}
