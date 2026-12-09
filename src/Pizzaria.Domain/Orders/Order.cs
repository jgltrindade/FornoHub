using Pizzaria.Domain.Common;
using Pizzaria.Domain.Payments;

namespace Pizzaria.Domain.Orders;

/// <summary>Quem está alterando o pedido. Role nula = sistema (ex.: confirmação de pagamento).</summary>
public sealed record StatusChangeActor(Guid? UserId, string Name, UserRole? Role)
{
    public static readonly StatusChangeActor System = new(null, "Sistema", null);
    public bool IsSystem => Role is null;
}

/// <summary>
/// Pedido: pertence a exatamente uma unidade (RN-002) e guarda snapshots de nomes e preços (RN-007).
/// Status do pedido e status do pagamento são independentes (RN-018).
/// </summary>
public class Order : Entity
{
    private Order() { }

    public string Code { get; private set; } = "";
    public Guid StoreUnitId { get; private set; }
    public string StoreUnitName { get; private set; } = "";
    public Guid CustomerId { get; private set; }
    public string CustomerName { get; private set; } = "";
    public string? CustomerPhone { get; private set; }
    public FulfillmentType FulfillmentType { get; private set; }
    public OrderStatus Status { get; private set; }
    public PaymentMethod PaymentMethod { get; private set; }
    public PaymentStatus PaymentStatus { get; private set; }
    public Address? DeliveryAddress { get; private set; }
    public string? DeliveryAreaName { get; private set; }
    public string? Notes { get; private set; }

    public decimal Subtotal { get; private set; }
    public decimal DiscountTotal { get; private set; }
    public decimal DeliveryFee { get; private set; }
    public decimal Total { get; private set; }

    public Guid? PromotionId { get; private set; }
    public string? PromotionName { get; private set; }
    public string? CouponCode { get; private set; }

    public int EstimatedMinutes { get; private set; }
    public Guid? ClientRequestId { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }
    public Guid ConcurrencyStamp { get; private set; } = Guid.NewGuid();

    public List<OrderItem> Items { get; private set; } = [];
    public List<OrderStatusHistory> StatusHistory { get; private set; } = [];
    public List<Payment> Payments { get; private set; } = [];

    public bool RequiresOnlinePayment => PaymentMethod == PaymentMethod.Online;
    public bool IsFinal => Status is OrderStatus.Completed or OrderStatus.Cancelled;

    public static Order Create(
        Guid storeUnitId, string storeUnitName, Guid customerId, string customerName, string? customerPhone,
        FulfillmentType fulfillment, PaymentMethod paymentMethod, Address? deliveryAddress, string? deliveryAreaName,
        string? notes, decimal deliveryFee, decimal discountTotal,
        Guid? promotionId, string? promotionName, string? couponCode, int estimatedMinutes,
        Guid? clientRequestId, DateTime now, StatusChangeActor createdBy,
        Func<Guid, IEnumerable<OrderItem>> buildItems)
    {
        if (storeUnitId == Guid.Empty) throw new DomainException("O pedido precisa estar vinculado a uma unidade.");
        if (fulfillment == FulfillmentType.Delivery && deliveryAddress is null)
            throw new DomainException("Pedidos de entrega exigem endereço.");

        var order = new Order
        {
            Code = GenerateCode(),
            StoreUnitId = storeUnitId,
            StoreUnitName = storeUnitName,
            CustomerId = customerId,
            CustomerName = customerName,
            CustomerPhone = customerPhone,
            FulfillmentType = fulfillment,
            PaymentMethod = paymentMethod,
            PaymentStatus = PaymentStatus.Pending,
            DeliveryAddress = fulfillment == FulfillmentType.Delivery ? deliveryAddress!.Clone() : null,
            DeliveryAreaName = fulfillment == FulfillmentType.Delivery ? deliveryAreaName : null,
            Notes = notes,
            PromotionId = promotionId,
            PromotionName = promotionName,
            CouponCode = couponCode,
            EstimatedMinutes = estimatedMinutes,
            ClientRequestId = clientRequestId,
            CreatedAt = now,
            UpdatedAt = now,
            Status = paymentMethod == PaymentMethod.Online ? OrderStatus.AwaitingPayment : OrderStatus.Received
        };

        order.Items.AddRange(buildItems(order.Id));
        var topLevel = order.Items.Where(i => i.ParentItemId is null).ToList();
        if (topLevel.Count == 0) throw new DomainException("O pedido precisa ter ao menos um item.");

        order.Subtotal = Money.Round(topLevel.Sum(i => i.LineTotal));
        order.DeliveryFee = fulfillment == FulfillmentType.Delivery ? Money.Round(deliveryFee) : 0m;
        order.DiscountTotal = Money.Round(Math.Min(Math.Max(discountTotal, 0), order.Subtotal));
        order.Total = Money.Round(order.Subtotal - order.DiscountTotal + order.DeliveryFee);
        if (order.Total < 0) throw new DomainException("O total do pedido não pode ser negativo.");

        order.AddHistory(null, order.Status, createdBy, now, "Pedido criado");
        return order;
    }

    public IReadOnlyCollection<OrderStatus> AllowedTransitions(StatusChangeActor actor) =>
        OrderStatusMachine.AllowedTargets(this, actor.Role);

    public void ChangeStatus(OrderStatus target, StatusChangeActor actor, DateTime now, string? note = null)
    {
        if (!OrderStatusMachine.CanTransition(this, target, actor.Role))
            throw new DomainException(
                $"Transição de {Status} para {target} não é permitida para este pedido/perfil.");

        var previous = Status;
        Status = target;
        if (target == OrderStatus.Cancelled && PaymentStatus == PaymentStatus.Pending)
        {
            PaymentStatus = PaymentStatus.Cancelled;
            foreach (var p in Payments.Where(p => p.Status == PaymentStatus.Pending)) p.UpdateStatus(PaymentStatus.Cancelled, now);
        }
        Touch(now);
        AddHistory(previous, target, actor, now, note);
    }

    /// <summary>
    /// Aplica o resultado de pagamento confirmado pelo backend/gateway (nunca pelo frontend).
    /// Pagamento online aprovado libera o pedido para a fila (AwaitingPayment → Received).
    /// </summary>
    public void ApplyPaymentStatus(PaymentStatus status, DateTime now)
    {
        if (PaymentStatus == status) return;
        if (PaymentStatus == PaymentStatus.Approved && status is PaymentStatus.Pending or PaymentStatus.Rejected)
            return; // aprovação já registrada não regride por notificação atrasada

        PaymentStatus = status;
        Touch(now);

        if (status == PaymentStatus.Approved && Status == OrderStatus.AwaitingPayment)
        {
            var previous = Status;
            Status = OrderStatus.Received;
            AddHistory(previous, Status, StatusChangeActor.System, now, "Pagamento aprovado");
        }
    }

    public void AddPayment(Payment payment)
    {
        if (payment.OrderId != Id) throw new DomainException("Pagamento não pertence ao pedido.");
        Payments.Add(payment);
        PaymentStatus = payment.Status;
    }

    private void AddHistory(OrderStatus? from, OrderStatus to, StatusChangeActor actor, DateTime now, string? note) =>
        StatusHistory.Add(new OrderStatusHistory
        {
            OrderId = Id,
            FromStatus = from,
            ToStatus = to,
            ChangedAt = now,
            ChangedByUserId = actor.UserId,
            ChangedByName = actor.Name,
            Note = note
        });

    private void Touch(DateTime now)
    {
        UpdatedAt = now;
        ConcurrencyStamp = Guid.NewGuid();
    }

    private static string GenerateCode()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Span<char> chars = stackalloc char[7];
        for (var i = 0; i < chars.Length; i++) chars[i] = alphabet[Random.Shared.Next(alphabet.Length)];
        return new string(chars);
    }
}

/// <summary>
/// Item do pedido com snapshot. Itens de combo têm componentes filhos (ParentItemId) com preço zero
/// para registrar o que foi entregue sem alterar o total (RN-015).
/// </summary>
public class OrderItem : Entity
{
    public Guid OrderId { get; set; }
    public Guid? ParentItemId { get; set; }
    public OrderItemKind Kind { get; set; }
    public Guid? ProductId { get; set; }
    public Guid? ComboId { get; set; }
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public Guid? PizzaSizeId { get; set; }
    public string? PizzaSizeName { get; set; }
    public int Quantity { get; set; }
    /// <summary>Preço base unitário (produto, pizza pela regra de sabores ou combo).</summary>
    public decimal UnitPrice { get; set; }
    /// <summary>Soma dos adicionais por unidade.</summary>
    public decimal AddonsUnitPrice { get; set; }
    /// <summary>Borda escolhida (pizza ou pizza de combo). Nula = borda tradicional.</summary>
    public Guid? CrustId { get; set; }
    public string? CrustName { get; set; }
    /// <summary>Preço das bordas por unidade do item (no combo, soma das bordas das pizzas).</summary>
    public decimal CrustUnitPrice { get; set; }
    public decimal LineTotal { get; set; }
    public string? Notes { get; set; }

    public List<OrderItemFlavor> Flavors { get; set; } = [];
    public List<OrderItemAddon> Addons { get; set; } = [];
}

public class OrderItemFlavor : Entity
{
    public Guid OrderItemId { get; set; }
    public Guid PizzaFlavorId { get; set; }
    public string FlavorName { get; set; } = "";
    public decimal Price { get; set; }
}

public class OrderItemAddon : Entity
{
    public Guid OrderItemId { get; set; }
    public Guid AddonId { get; set; }
    public string AddonName { get; set; } = "";
    public decimal UnitPrice { get; set; }
}

public class OrderStatusHistory : Entity
{
    public Guid OrderId { get; set; }
    public OrderStatus? FromStatus { get; set; }
    public OrderStatus ToStatus { get; set; }
    public DateTime ChangedAt { get; set; }
    public Guid? ChangedByUserId { get; set; }
    public string ChangedByName { get; set; } = "";
    public string? Note { get; set; }
}
