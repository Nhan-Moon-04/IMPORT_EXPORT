using System.ComponentModel.DataAnnotations;
using XNK.Core.Enums;

namespace XNK.Core.Entities;

public class Supplier : BaseEntity
{
    [Required, MaxLength(200)]
    public string CompanyName { get; set; } = string.Empty;

    [MaxLength(200)]
    public string? TradeName { get; set; }

    [MaxLength(500)]
    public string? Address { get; set; }

    [MaxLength(100)]
    public string? Country { get; set; }

    [MaxLength(50)]
    public string? TaxCode { get; set; }

    [MaxLength(100)]
    public string? ContactPerson { get; set; }

    [MaxLength(100)]
    public string? Email { get; set; }

    [MaxLength(20)]
    public string? Phone { get; set; }

    [MaxLength(50)]
    public string? Fax { get; set; }

    [MaxLength(120)]
    public string? BankAccount { get; set; }

    [MaxLength(200)]
    public string? BankName { get; set; }

    [MaxLength(400)]
    public string? BankAddress { get; set; }

    [MaxLength(150)]
    public string? Representative { get; set; }

    [MaxLength(200)]
    public string? PaymentTerms { get; set; }

    public DeliveryTerm? DeliveryTerm { get; set; }

    [MaxLength(200)]
    public string? DefaultPortOfDestination { get; set; }

    [MaxLength(200)]
    public string? DefaultShippingTerm { get; set; }

    [MaxLength(150)]
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }

    [MaxLength(150)]
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }

    [MaxLength(150)]
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }

    // Navigation
    public ICollection<Shipment> Shipments { get; set; } = new List<Shipment>();
    public ICollection<PurchaseOrder> PurchaseOrders { get; set; } = new List<PurchaseOrder>();
}

public class Customer : BaseEntity
{
    [Required, MaxLength(200)]
    public string CompanyName { get; set; } = string.Empty;

    [MaxLength(500)]
    public string? Address { get; set; }

    [MaxLength(100)]
    public string? Country { get; set; }

    [MaxLength(50)]
    public string? TaxCode { get; set; }

    [MaxLength(100)]
    public string? ContactPerson { get; set; }

    [MaxLength(100)]
    public string? Email { get; set; }

    [MaxLength(20)]
    public string? Phone { get; set; }

    [MaxLength(50)]
    public string? Fax { get; set; }

    [MaxLength(120)]
    public string? BankAccount { get; set; }

    [MaxLength(200)]
    public string? BankName { get; set; }

    [MaxLength(400)]
    public string? BankAddress { get; set; }

    [MaxLength(150)]
    public string? Representative { get; set; }

    [MaxLength(200)]
    public string? PaymentTerms { get; set; }

    public DeliveryTerm? DeliveryTerm { get; set; }

    [MaxLength(200)]
    public string? DefaultPortOfDestination { get; set; }

    [MaxLength(200)]
    public string? DefaultShippingTerm { get; set; }

    [MaxLength(150)]
    public string? ContractArt2Title { get; set; }
    public string? ContractArt2Body { get; set; }

    [MaxLength(150)]
    public string? ContractArt3Title { get; set; }
    public string? ContractArt3Body { get; set; }

    [MaxLength(150)]
    public string? ContractArt4Title { get; set; }
    public string? ContractArt4Body { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }

    // Navigation
    public ICollection<Shipment> Shipments { get; set; } = new List<Shipment>();
    public ICollection<SalesOrder> SalesOrders { get; set; } = new List<SalesOrder>();
}

public class Partner : BaseEntity
{
    [Required, MaxLength(200)]
    public string CompanyName { get; set; } = string.Empty;

    public PartnerType Type { get; set; }

    [MaxLength(500)]
    public string? Address { get; set; }

    [MaxLength(100)]
    public string? Country { get; set; }

    [MaxLength(100)]
    public string? ContactPerson { get; set; }

    [MaxLength(100)]
    public string? Email { get; set; }

    [MaxLength(20)]
    public string? Phone { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }
}
