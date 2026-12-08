import { TestBed } from '@angular/core/testing';
import { CartStore, CartLine } from './cart.store';

const line = (label = 'Refrigerante'): Omit<CartLine, 'key'> => ({
  kind: 'Product', productId: 'p1', flavorIds: [], addonIds: [], comboPizzas: [], quantity: 1, label, detail: ''
});

describe('CartStore', () => {
  let cart: CartStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    cart = TestBed.inject(CartStore);
  });

  it('vincula o carrinho à unidade do primeiro item', () => {
    expect(cart.add('centro', line())).toBe(true);
    expect(cart.unitId()).toBe('centro');
    expect(cart.count()).toBe(1);
  });

  // Cenário 6: o carrinho não permite misturar unidades.
  it('recusa item de outra unidade sem alterar o carrinho', () => {
    cart.add('centro', line());
    expect(cart.add('filial', line('Outro'))).toBe(false);
    expect(cart.unitId()).toBe('centro');
    expect(cart.lines().length).toBe(1);
  });

  // Cenário 7: trocar a unidade limpa o carrinho somente após confirmação.
  it('não troca a unidade nem limpa os itens quando a confirmação é negada', async () => {
    cart.add('centro', line());
    const changed = await cart.changeUnit('filial', async () => false);
    expect(changed).toBe(false);
    expect(cart.unitId()).toBe('centro');
    expect(cart.lines().length).toBe(1);
  });

  it('limpa o carrinho e troca a unidade quando confirmado', async () => {
    cart.add('centro', line());
    cart.setCoupon('bemvindo10');
    const changed = await cart.changeUnit('filial', async () => true);
    expect(changed).toBe(true);
    expect(cart.unitId()).toBe('filial');
    expect(cart.isEmpty()).toBe(true);
    expect(cart.couponCode()).toBeNull();
  });

  it('não pede confirmação quando o carrinho está vazio', async () => {
    let asked = false;
    await cart.changeUnit('filial', async () => { asked = true; return true; });
    expect(asked).toBe(false);
    expect(cart.unitId()).toBe('filial');
  });

  it('limita quantidades e envia somente escolhas (sem preços) ao backend', () => {
    cart.add('centro', line());
    const key = cart.lines()[0].key;
    cart.setQuantity(key, 999);
    expect(cart.lines()[0].quantity).toBe(50);
    const items = cart.toItems();
    expect(items[0]).not.toHaveProperty('label');
    expect(items[0]).not.toHaveProperty('price');
  });
});
