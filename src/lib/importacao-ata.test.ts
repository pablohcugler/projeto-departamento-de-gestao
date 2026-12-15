import { describe, expect, it } from "vitest";
import {
  extrairDadosAtaTexto,
  extrairDataRelatorioTexto,
  extrairDataRelatorioUltimaPagina,
  extrairItensAtaTexto,
  extrairItensDocumentoAtaTexto,
  localizarCabecalhoPdf,
  numeroBR,
  reconstruirLinhasPdf,
} from "./importacao-ata";

describe("leitura do relatório de saldo da ata", () => {
  it("preserva códigos, fornecedor, unidade e valores brasileiros", () => {
    const texto = [
      "Fornecedor: 5400 - GILBERTO DOMINGUES MERCEARIA - ME",
      "Cd. Item   Cd. Produto   Descrição                         Unidade   Vl. Unitário   Qtd. Saldo   Vl. Total (Saldo)",
      "  0002   15.04458   ACENDEDOR DE SEGURANÇA, caixa com 40 palitos.       MÇ      3,7100       544,0000       2.018,24",
      "Valor Total do Fornecedor: 2.018,24",
    ].join("\n");
    expect(extrairItensAtaTexto(texto)).toEqual([
      {
        codigo_item: "0002",
        codigo_produto: "15.04458",
        descricao: "ACENDEDOR DE SEGURANÇA, caixa com 40 palitos.",
        fornecedor: "GILBERTO DOMINGUES MERCEARIA - ME",
        unidade: "MÇ",
        preco_unitario: 3.71,
        quantidade: 544,
        valor_total: 2018.24,
      },
    ]);
  });

  it("reconstrói as colunas a partir das coordenadas dos fragmentos PDF", () => {
    const linha = (y: number, itens: Array<[string, number, number]>) =>
      itens.map(([str, x, width]) => ({
        str, x, y, width, height: 8, fontSize: 8,
      }));

    const paginas = [[
      ...linha(100, [
        ["Fornecedor:", 20, 50], ["5400", 90, 18], ["-", 112, 3],
        ["GILBERTO", 120, 35], ["DOMINGUES", 158, 45],
        ["MERCEARIA", 207, 43], ["-", 253, 3], ["ME", 260, 11],
      ]),
      ...linha(90, [
        ["0002", 49, 18], ["15.04458", 87, 34],
        ["ACENDEDOR, TIPO FOSFORO de segurança,", 170, 180],
        ["MÇ", 540, 14], ["3,7100", 599, 28],
        ["544,0000", 685, 36], ["2.018,24", 756, 33],
      ]),
      ...linha(80, [["resistente, com ponta abrasiva e lixa externa.", 170, 180]]),
    ]];

    const texto = reconstruirLinhasPdf(paginas).join("\n");
    const itens = extrairItensAtaTexto(texto);
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({
      codigo_item: "0002",
      codigo_produto: "15.04458",
      fornecedor: "GILBERTO DOMINGUES MERCEARIA - ME",
      unidade: "MÇ",
      preco_unitario: 3.71,
      quantidade: 544,
      valor_total: 2018.24,
    });
    expect(itens[0]?.descricao).toContain("resistente, com ponta abrasiva");
  });

  it("anexa linhas de continuação à descrição e troca o fornecedor no cabeçalho seguinte", () => {
    const texto = [
      "Fornecedor: 5400 - FORNECEDOR A LTDA",
      "  0002   15.04458   ITEM COM DESCRIÇÃO                         UND      2,5000       4,0000          10,00",
      "continuação da descrição na página seguinte",
      "Fornecedor: 5631 - FORNECEDOR B LTDA",
      "  0003   15.04459   OUTRO ITEM                                 CX       9,0000       2,0000          18,00",
      "CAJATI, 10 de Novembro de 2026.",
    ].join("\n");
    const itens = extrairItensAtaTexto(texto);
    expect(itens).toHaveLength(2);
    expect(itens[0]?.descricao).toContain("continuação da descrição");
    expect(itens[1]?.fornecedor).toBe("FORNECEDOR B LTDA");
  });

  it("importa códigos de produto com sufixo, unidades M3 e itens com saldo zero do relatório JL Soft", () => {
    const texto = [
      "PREFEITURA MUNICIPAL DE CAJATI",
      "RELAÇÃO DE SALDO DISPONÍVEL PARA ATA DE REGISTRO DE PREÇO",
      "Modalidade: 12 - Pregão Eletrônico Sequência: 63/2026 Data Início: 02/10/2026 Ata: 38/2026",
      "Processo/Ano: 593/2026 Data da Licitação: 28/09/2026 Data Fim: 02/10/2027",
      "Fornecedor: 14559 - FORNECEDOR TESTE LTDA",
      "  0013  44.26166-1  Locação de brinquedo inflável chute a gol  SV  680,0000  23,0000  15.640,00",
      "  0014  44.26166-2  Locação de brinquedo inflável chute a gol  SV  989,9900  0,0000  0,00",
      "Fornecedor: 301 - OXIGÊNIO TESTE LTDA",
      "  0001  30.20552  Oxigênio gás medicinal  M3  8,2000  7.660,0000  62.812,00",
      "CAJATI, 4 de Dezembro de 2026.",
    ].join("\n");

    const dados = extrairDadosAtaTexto(texto);
    const itens = extrairItensAtaTexto(texto);
    expect(dados).toMatchObject({
      numero: "38/2026",
      processo: "593/2026",
      pregao: "63/2026",
      data_homologacao: "2026-09-28",
      data_vencimento: "2027-10-02",
      formato_relatorio_saldo: true,
      data_inicio_vigencia: "2026-10-02",
    });
    expect(itens).toHaveLength(3);
    expect(itens[0]).toMatchObject({ codigo_produto: "44.26166-1", quantidade: 23, fornecedor: "FORNECEDOR TESTE LTDA" });
    expect(itens[1]).toMatchObject({ codigo_produto: "44.26166-2", quantidade: 0, fornecedor: "FORNECEDOR TESTE LTDA" });
    expect(itens[2]).toMatchObject({ codigo_produto: "30.20552", unidade: "M3", quantidade: 7660, fornecedor: "OXIGÊNIO TESTE LTDA" });
  });

  it("converte números brasileiros", () => {
    expect(numeroBR("2.018,24")).toBe(2018.24);
    expect(numeroBR("544,0000")).toBe(544);
  });

  it("extrai a data do relatório no formato por extenso, inclusive com acento", () => {
    expect(extrairDataRelatorioTexto("CAJATI, 15 de Novembro de 2026.")).toBe("2026-11-15");
    expect(extrairDataRelatorioTexto("Cajati, 9 de março de 2026.")).toBe("2026-03-09");
  });

  it("extrai a data numérica da última página quando estiver em dd/mm/aaaa", () => {
    expect(extrairDataRelatorioTexto("Emitido em 15/11/2026")).toBe("2026-11-15");
  });

  it("não aceita datas impossíveis ou ausentes", () => {
    expect(extrairDataRelatorioTexto("Cajati, 32 de Novembro de 2026.")).toBeNull();
    expect(extrairDataRelatorioTexto("sem data no rodapé")).toBeNull();
  });


  it("usa somente a data que está na última página do PDF", () => {
    const linha = (y: number, str: string) => ({
      str, x: 30, y, width: str.length * 4, height: 8, fontSize: 8,
    });
    const paginas = [
      [linha(20, "CAJATI, 14 de Novembro de 2026.")],
      [linha(20, "CAJATI, 15 de Novembro de 2026.")],
    ];
    expect(extrairDataRelatorioUltimaPagina(paginas)).toBe("2026-11-15");
  });


  it("localiza cabeçalho PDF no início ou após metadados do gerador", () => {
    expect(localizarCabecalhoPdf(new TextEncoder().encode("%PDF-1.7\\n"))).toBe(0);
    expect(localizarCabecalhoPdf(new TextEncoder().encode("prefixo\\n%PDF-1.7\\n"))).toBe(9);
    expect(localizarCabecalhoPdf(new TextEncoder().encode("arquivo sem cabeçalho"))).toBe(-1);
  });

  it("extrai os dados cadastrais da ata e aplica os mapeamentos solicitados", () => {
    const texto = [
      "PREFEITURA MUNICIPAL DE CAJATI",
      "ATA DE REGISTRO DE PREÇOS Nº 24/2026",
      "Processo/Ano: 229/2026",
      "Objeto: Aquisição de materiais de consumo para atendimento das unidades municipais.",
      "Data da Licitação: 11/08/2026",
      "Data Fim: 11/08/2027",
      "Sequência: 20/2026",
    ].join("\n");
    expect(extrairDadosAtaTexto(texto)).toEqual({
      numero: "24/2026",
      processo: "229/2026",
      objeto: "Aquisição de materiais de consumo para atendimento das unidades municipais.",
      data_homologacao: "2026-08-11",
      data_vencimento: "2027-08-11",
      pregao: "20/2026",
    });
  });

  it("não inventa campos que não estejam identificados no documento", () => {
    expect(extrairDadosAtaTexto("ATA DE REGISTRO DE PREÇOS\nObjeto: Compra de materiais.")).toEqual({
      objeto: "Compra de materiais.",
    });
  });

  it("mapeia Data Fim para vencimento mesmo quando a data aparece na linha seguinte", () => {
    const texto = [
      "ATA DE REGISTRO DE PREÇOS Nº 24/2026",
      "Data Início:",
      "11/08/2026",
      "Data Fim:",
      "11/08/2027",
      "A presente Ata tem por objeto a aquisição de materiais hospitalares para as unidades municipais.",
    ].join("\n");
    expect(extrairDadosAtaTexto(texto)).toMatchObject({
      data_homologacao: "2026-08-11",
      data_vencimento: "2027-08-11",
      objeto: "a aquisição de materiais hospitalares para as unidades municipais",
    });
  });

  it("importa os itens com código, descrição, unidade, quantidade, preços e fornecedor", () => {
    const texto = [
      "Fornecedor: 123 - EMPRESA COMERCIAL LTDA",
      "ITEM DESCRIÇÃO UNIDADE QUANTIDADE VALOR UNITÁRIO VALOR TOTAL",
      "Item 01 ACENDEDOR TIPO FÓSFORO UN 10 3,50 35,00",
      "02 ARROZ TIPO 1 PACOTE 30 25,50 765,00",
    ].join("\n");
    const itens = extrairItensDocumentoAtaTexto(texto);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toMatchObject({
      codigo_item: "01",
      descricao: "ACENDEDOR TIPO FÓSFORO",
      unidade: "UN",
      quantidade: 10,
      preco_unitario: 3.5,
      valor_total: 35,
      fornecedor: "EMPRESA COMERCIAL LTDA",
    });
    expect(itens[1]).toMatchObject({
      codigo_item: "02",
      descricao: "ARROZ TIPO 1",
      unidade: "PACOTE",
      quantidade: 30,
      preco_unitario: 25.5,
      valor_total: 765,
      fornecedor: "EMPRESA COMERCIAL LTDA",
    });
  });

  it("aceita item sem fornecedor identificado e sem valor total impresso", () => {
    const itens = extrairItensDocumentoAtaTexto("01 COPO DESCARTÁVEL PCT 100 5,25");
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({
      codigo_item: "01",
      descricao: "COPO DESCARTÁVEL",
      unidade: "PCT",
      quantidade: 100,
      preco_unitario: 5.25,
      valor_total: 525,
      fornecedor: "",
    });
  });

  it("usa Data da Licitação para homologação e Data Fim para vencimento", () => {
    const texto = [
      "ATA DE REGISTRO DE PREÇOS Nº 31/2026",
      "Data da Licitação: 05/09/2026",
      "Data Fim: 04/09/2027",
    ].join("\n");
    expect(extrairDadosAtaTexto(texto)).toMatchObject({
      data_homologacao: "2026-09-05",
      data_vencimento: "2027-09-04",
    });
  });

});
