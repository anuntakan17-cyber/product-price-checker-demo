export function createShopCore(wasm) {
  return {
    ...wasm,
    search(products, query) {
      const entries = products.map(({ name, detail }) => ({ name, detail }));
      return JSON.parse(
        wasm.search_products(JSON.stringify(entries), query),
      ).map((index) => products[index]);
    },
    cart(products) {
      const entries = products.map(({ id, name, detail, price }) => ({
        id,
        name,
        detail,
        price,
      }));
      const summary = JSON.parse(wasm.cart_summary(JSON.stringify(entries)));
      for (const item of summary.items) {
        item.img =
          products.find(
            (product) =>
              product.id === item.id && Number(product.price) === item.price,
          )?.img || "";
      }
      return summary;
    },
    split(total, balance) {
      return JSON.parse(wasm.wallet_split(total, balance));
    },
    debts(sales) {
      return JSON.parse(wasm.group_debts(JSON.stringify(sales)));
    },
    remaining: wasm.remaining_balance,
    promptpay: wasm.promptpay_payload,
  };
}
