using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using XNK.Core.Entities;
using XNK.Core.Enums;

namespace XNK.Infrastructure.Data;

public class AppDbContext : DbContext
{
    private readonly IHttpContextAccessor? _httpContextAccessor;

    public AppDbContext(DbContextOptions<AppDbContext> options, IHttpContextAccessor? httpContextAccessor = null) : base(options)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    /// <summary>
    /// Monotonic data version bumped on any business write so server-side GET caches invalidate instantaneously.
    /// </summary>
    private static long _dataVersion = 1;
    public static long DataVersion => Interlocked.Read(ref _dataVersion);
    public static void BumpDataVersion() => Interlocked.Increment(ref _dataVersion);

    /// <summary>
    /// Raised immediately after SaveChangesAsync when User/Role/Permission RBAC state changes
    /// (userId != null for single-user changes; null for Role/Permission changes -> clear all).
    /// </summary>
    public static event Action<Guid?>? RbacDataChanged;

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var rbacInvalidation = DetectRbacInvalidation();
        var auditEntries = BuildAuditLogs();
        var hasBusinessWrite = auditEntries.Count > 0;
        if (auditEntries.Count > 0)
        {
            AuditLogs.AddRange(auditEntries);
        }
        var affected = await base.SaveChangesAsync(cancellationToken);
        if (hasBusinessWrite)
        {
            BumpDataVersion();
        }
        if (rbacInvalidation.Changed)
        {
            RbacDataChanged?.Invoke(rbacInvalidation.UserId);
        }
        return affected;
    }

    private (bool Changed, Guid? UserId) DetectRbacInvalidation()
    {
        bool anyChange = false;
        Guid? singleUserId = null;
        bool clearAll = false;

        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
                continue;

            if (entry.Entity is Role or Permission)
            {
                anyChange = true;
                clearAll = true;
                break;
            }

            if (entry.Entity is User u)
            {
                if (entry.State == EntityState.Modified)
                {
                    var touchesRbac = entry.Properties.Any(p =>
                        p.IsModified && p.Metadata.Name is not ("RefreshToken" or "RefreshTokenExpiryTime" or "LastLoginAt" or "UpdatedAt"));
                    if (!touchesRbac) continue;
                }
                anyChange = true;
                if (singleUserId == null) singleUserId = u.Id;
                else if (singleUserId != u.Id) clearAll = true;
            }
        }

        return (anyChange, clearAll ? null : singleUserId);
    }

    private List<AuditLog> BuildAuditLogs()
    {
        var entries = ChangeTracker.Entries()
            .Where(e => e.Entity is not AuditLog &&
                        e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();

        if (entries.Count == 0) return new List<AuditLog>();

        var httpCtx = _httpContextAccessor?.HttpContext;
        var userId = httpCtx?.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        var userName = httpCtx?.User?.FindFirstValue(ClaimTypes.Name) ?? httpCtx?.User?.Identity?.Name ?? "system";
        var ip = (httpCtx?.Items.TryGetValue("XnkResolvedPublicIp", out var resolvedIp) == true ? resolvedIp as string : null)
                 ?? httpCtx?.Connection?.RemoteIpAddress?.ToString();
        if (ip == "::1") ip = "127.0.0.1";

        var list = new List<AuditLog>();
        foreach (var entry in entries)
        {
            var entityType = entry.Entity.GetType().Name;

            // Skip noisy auth token updates on User
            if (entry.Entity is User && entry.State == EntityState.Modified)
            {
                var changedProps = entry.Properties
                    .Where(p => p.IsModified && p.Metadata.Name is not ("RefreshToken" or "RefreshTokenExpiryTime" or "LastLoginAt" or "UpdatedAt"))
                    .Select(p => p.Metadata.Name)
                    .ToList();
                if (changedProps.Count == 0) continue;
            }

            var action = entry.State switch
            {
                EntityState.Added => AuditAction.Create,
                EntityState.Deleted => AuditAction.Delete,
                _ => AuditAction.Update
            };

            if (entry.State == EntityState.Modified && entry.Entity is BaseEntity)
            {
                var isDeletedProp = entry.Properties.FirstOrDefault(p => p.Metadata.Name == "IsDeleted");
                if (isDeletedProp != null && Equals(isDeletedProp.OriginalValue, false) && Equals(isDeletedProp.CurrentValue, true))
                {
                    action = AuditAction.Delete;
                }
            }

            var entityId = (entry.Entity as BaseEntity)?.Id;
            var oldDict = new Dictionary<string, object?>();
            var newDict = new Dictionary<string, object?>();

            foreach (var prop in entry.Properties)
            {
                var propName = prop.Metadata.Name;
                if (propName is "PasswordHash" or "RefreshToken" or "RefreshTokenExpiryTime") continue;
                if (entry.State == EntityState.Added)
                {
                    newDict[propName] = prop.CurrentValue;
                }
                else if (entry.State == EntityState.Deleted)
                {
                    oldDict[propName] = prop.OriginalValue;
                }
                else if (prop.IsModified)
                {
                    oldDict[propName] = prop.OriginalValue;
                    newDict[propName] = prop.CurrentValue;
                }
            }

            if (entry.State == EntityState.Modified && oldDict.Count == 0 && newDict.Count == 0) continue;

            var summary = DescribeEntity(entry);
            var actionVerb = action switch
            {
                AuditAction.Create => "Tạo mới",
                AuditAction.Delete => "Xóa",
                _ => "Cập nhật"
            };

            list.Add(new AuditLog
            {
                UserId = userId,
                UserName = userName,
                Timestamp = DateTime.UtcNow,
                Action = action,
                Module = ResolveModule(entityType),
                EntityType = entityType,
                EntityId = entityId,
                OldValues = oldDict.Count > 0 ? JsonSerializer.Serialize(oldDict) : null,
                NewValues = newDict.Count > 0 ? JsonSerializer.Serialize(newDict) : null,
                IpAddress = ip ?? "127.0.0.1",
                Description = $"{actionVerb} {summary}"
            });
        }
        return list;
    }

    private static string ResolveModule(string entityType) => entityType switch
    {
        "Shipment" or "ShipmentItem" => "Shipments",
        "Invoice" or "InvoiceItem" or "PackingList" or "PackingListItem" or "ExportDocumentPack" or "ExportPackingLot" or "ExportPackingCarton" or "ExportPackUploadHistory" => "Documents",
        "Document" => "Documents",
        "CustomsDeclaration" => "Customs",
        "Booking" or "Container" => "Logistics",
        "Product" or "ProductSpecification" => "Products",
        "ProductPurchasePrice" or "ProductSalePrice" => "Pricing",
        "Supplier" or "Customer" or "Partner" or "CompanyProfile" => "Partners",
        "PurchaseOrder" or "PurchaseOrderItem" or "SalesOrder" or "SalesOrderItem" => "Orders",
        "User" or "Role" or "Permission" => "System",
        _ => "System"
    };

    private static string DescribeEntity(EntityEntry entry)
    {
        string GetProp(string name) => entry.Properties.FirstOrDefault(p => p.Metadata.Name == name)?.CurrentValue?.ToString()
            ?? entry.Properties.FirstOrDefault(p => p.Metadata.Name == name)?.OriginalValue?.ToString() ?? "";

        return entry.Entity switch
        {
            Shipment => $"Lô hàng {GetProp("ShipmentCode")}",
            Invoice => $"Chứng từ {GetProp("InvoiceNumber")}",
            CustomsDeclaration => $"Tờ khai HQ {GetProp("DeclarationNumber")}",
            Document => $"Tệp {(string.IsNullOrEmpty(GetProp("OriginalFileName")) ? GetProp("FileName") : GetProp("OriginalFileName"))}",
            Product => $"Sản phẩm {GetProp("SKU")} - {GetProp("Name")}",
            Supplier => $"NCC {GetProp("CompanyName")}",
            Customer => $"Khách hàng {GetProp("CompanyName")}",
            CompanyProfile => $"Công ty Bên A {GetProp("CompanyName")}",
            ExportDocumentPack => $"Bộ chứng từ XK {GetProp("ContractNo")}",
            ExportPackUploadHistory => $"Lịch sử upload Excel v{GetProp("VersionNumber")}",
            Booking => $"Booking {GetProp("BookingNumber")}",
            Container => $"Container {GetProp("ContainerNumber")}",
            User => $"Tài khoản @{GetProp("Username")}",
            Permission => $"Quyền {GetProp("Module")}",
            _ => entry.Entity.GetType().Name
        };
    }

    // Auth & Users
    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();

    // Products
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductSpecification> ProductSpecifications => Set<ProductSpecification>();

    // Partners
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Partner> Partners => Set<Partner>();

    // Orders
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderItem> PurchaseOrderItems => Set<PurchaseOrderItem>();
    public DbSet<SalesOrder> SalesOrders => Set<SalesOrder>();
    public DbSet<SalesOrderItem> SalesOrderItems => Set<SalesOrderItem>();

    // Shipments
    public DbSet<Shipment> Shipments => Set<Shipment>();
    public DbSet<ShipmentItem> ShipmentItems => Set<ShipmentItem>();

    // Invoices
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceItem> InvoiceItems => Set<InvoiceItem>();

    // Packing Lists
    public DbSet<PackingList> PackingLists => Set<PackingList>();
    public DbSet<PackingListItem> PackingListItems => Set<PackingListItem>();

    // Documents & Audit
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    // Additional Tracking
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Container> Containers => Set<Container>();
    public DbSet<CustomsDeclaration> CustomsDeclarations => Set<CustomsDeclaration>();

    // Pricing
    public DbSet<ProductPurchasePrice> ProductPurchasePrices => Set<ProductPurchasePrice>();
    public DbSet<ProductSalePrice> ProductSalePrices => Set<ProductSalePrice>();

    // Company Profile (Party A) & Export Document Pack
    public DbSet<CompanyProfile> CompanyProfiles => Set<CompanyProfile>();
    public DbSet<ExportDocumentPack> ExportDocumentPacks => Set<ExportDocumentPack>();
    public DbSet<ExportPackingLot> ExportPackingLots => Set<ExportPackingLot>();
    public DbSet<ExportPackingCarton> ExportPackingCartons => Set<ExportPackingCarton>();
    public DbSet<ExportPackUploadHistory> ExportPackUploadHistories => Set<ExportPackUploadHistory>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // ========== Global query filter for soft delete ==========
        modelBuilder.Entity<Product>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<ProductSpecification>().HasQueryFilter(e => !e.IsDeleted && !e.Product.IsDeleted);
        modelBuilder.Entity<ProductPurchasePrice>().HasQueryFilter(e => !e.IsDeleted && !e.Product.IsDeleted);
        modelBuilder.Entity<ProductSalePrice>().HasQueryFilter(e => !e.IsDeleted && !e.PurchasePrice.IsDeleted && !e.PurchasePrice.Product.IsDeleted);
        modelBuilder.Entity<Supplier>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<Customer>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<PurchaseOrder>().HasQueryFilter(e => !e.IsDeleted && !e.Supplier.IsDeleted);
        modelBuilder.Entity<PurchaseOrderItem>().HasQueryFilter(e => !e.IsDeleted && !e.PurchaseOrder.IsDeleted && !e.PurchaseOrder.Supplier.IsDeleted && !e.Product.IsDeleted);
        modelBuilder.Entity<SalesOrder>().HasQueryFilter(e => !e.IsDeleted && !e.Customer.IsDeleted);
        modelBuilder.Entity<SalesOrderItem>().HasQueryFilter(e => !e.IsDeleted && !e.SalesOrder.IsDeleted && !e.SalesOrder.Customer.IsDeleted && !e.Product.IsDeleted);
        modelBuilder.Entity<Shipment>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<ShipmentItem>().HasQueryFilter(e => !e.IsDeleted && !e.Shipment.IsDeleted && !e.Product.IsDeleted);
        modelBuilder.Entity<Invoice>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<InvoiceItem>().HasQueryFilter(e => !e.IsDeleted && !e.Invoice.IsDeleted);
        modelBuilder.Entity<PackingList>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<PackingListItem>().HasQueryFilter(e => !e.IsDeleted && !e.PackingList.IsDeleted);
        modelBuilder.Entity<Document>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<User>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<Booking>().HasQueryFilter(e => !e.IsDeleted && !e.Shipment.IsDeleted);
        modelBuilder.Entity<Container>().HasQueryFilter(e => !e.IsDeleted && !e.Shipment.IsDeleted);
        modelBuilder.Entity<CustomsDeclaration>().HasQueryFilter(e => !e.IsDeleted && !e.Shipment.IsDeleted);
        modelBuilder.Entity<CompanyProfile>().HasQueryFilter(e => !e.IsDeleted);
        modelBuilder.Entity<ExportDocumentPack>().HasQueryFilter(e => !e.IsDeleted && !e.Shipment.IsDeleted);
        modelBuilder.Entity<ExportPackingLot>().HasQueryFilter(e => !e.IsDeleted && !e.ExportDocumentPack.IsDeleted && !e.ExportDocumentPack.Shipment.IsDeleted);
        modelBuilder.Entity<ExportPackingCarton>().HasQueryFilter(e => !e.IsDeleted && !e.ExportPackingLot.IsDeleted && !e.ExportPackingLot.ExportDocumentPack.IsDeleted && !e.ExportPackingLot.ExportDocumentPack.Shipment.IsDeleted);
        modelBuilder.Entity<ExportPackUploadHistory>().HasQueryFilter(e => !e.IsDeleted && !e.ExportDocumentPack.IsDeleted && !e.ExportDocumentPack.Shipment.IsDeleted);

        // ========== User ==========
        modelBuilder.Entity<User>(entity =>
        {
            entity.HasIndex(e => e.Username).IsUnique();
            entity.HasIndex(e => e.Email).IsUnique();
            entity.HasOne(e => e.Role)
                  .WithMany(r => r.Users)
                  .HasForeignKey(e => e.RoleId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        // ========== Permission ==========
        modelBuilder.Entity<Permission>(entity =>
        {
            entity.HasOne(e => e.Role)
                  .WithMany(r => r.Permissions)
                  .HasForeignKey(e => e.RoleId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ========== Product ==========
        modelBuilder.Entity<Product>(entity =>
        {
            entity.HasIndex(e => e.SKU).IsUnique();
            entity.HasOne(e => e.Specification)
                  .WithOne(s => s.Product)
                  .HasForeignKey<ProductSpecification>(s => s.ProductId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ========== Shipment ==========
        modelBuilder.Entity<Shipment>(entity =>
        {
            entity.HasIndex(e => e.ShipmentCode).IsUnique();
            entity.HasOne(e => e.Supplier)
                  .WithMany(s => s.Shipments)
                  .HasForeignKey(e => e.SupplierId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(e => e.Customer)
                  .WithMany(c => c.Shipments)
                  .HasForeignKey(e => e.CustomerId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
            entity.Property(e => e.TotalQuantity).HasPrecision(18, 4);
            entity.Property(e => e.TotalGrossWeight).HasPrecision(18, 4);
        });

        // ========== ShipmentItem ==========
        modelBuilder.Entity<ShipmentItem>(entity =>
        {
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.Items)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Product)
                  .WithMany(p => p.ShipmentItems)
                  .HasForeignKey(e => e.ProductId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.Property(e => e.Quantity).HasPrecision(18, 4);
            entity.Property(e => e.UnitPrice).HasPrecision(18, 4);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
            entity.Property(e => e.GrossWeight).HasPrecision(18, 4);
            entity.Property(e => e.NetWeight).HasPrecision(18, 4);
        });

        // ========== PurchaseOrder ==========
        modelBuilder.Entity<PurchaseOrder>(entity =>
        {
            entity.HasIndex(e => e.PONumber).IsUnique();
            entity.HasOne(e => e.Supplier)
                  .WithMany(s => s.PurchaseOrders)
                  .HasForeignKey(e => e.SupplierId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
        });

        modelBuilder.Entity<PurchaseOrderItem>(entity =>
        {
            entity.HasOne(e => e.PurchaseOrder)
                  .WithMany(po => po.Items)
                  .HasForeignKey(e => e.PurchaseOrderId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.Quantity).HasPrecision(18, 4);
            entity.Property(e => e.UnitPrice).HasPrecision(18, 4);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
        });

        // ========== SalesOrder ==========
        modelBuilder.Entity<SalesOrder>(entity =>
        {
            entity.HasIndex(e => e.SONumber).IsUnique();
            entity.HasOne(e => e.Customer)
                  .WithMany(c => c.SalesOrders)
                  .HasForeignKey(e => e.CustomerId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
        });

        modelBuilder.Entity<SalesOrderItem>(entity =>
        {
            entity.HasOne(e => e.SalesOrder)
                  .WithMany(so => so.Items)
                  .HasForeignKey(e => e.SalesOrderId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.Quantity).HasPrecision(18, 4);
            entity.Property(e => e.UnitPrice).HasPrecision(18, 4);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
        });

        // ========== Invoice ==========
        modelBuilder.Entity<Invoice>(entity =>
        {
            entity.HasIndex(e => new { e.InvoiceNumber, e.Type }).IsUnique().HasFilter("\"IsDeleted\" = false");
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.Invoices)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.SubTotal).HasPrecision(18, 4);
            entity.Property(e => e.Discount).HasPrecision(18, 4);
            entity.Property(e => e.OtherCharges).HasPrecision(18, 4);
            entity.Property(e => e.TotalValue).HasPrecision(18, 4);
        });

        modelBuilder.Entity<InvoiceItem>(entity =>
        {
            entity.HasOne(e => e.Invoice)
                  .WithMany(i => i.Items)
                  .HasForeignKey(e => e.InvoiceId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Product)
                  .WithMany(p => p.InvoiceItems)
                  .HasForeignKey(e => e.ProductId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.Property(e => e.Quantity).HasPrecision(18, 4);
            entity.Property(e => e.UnitPrice).HasPrecision(18, 4);
            entity.Property(e => e.Amount).HasPrecision(18, 4);
        });

        // ========== PackingList ==========
        modelBuilder.Entity<PackingList>(entity =>
        {
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.PackingLists)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Invoice)
                  .WithMany(i => i.PackingLists)
                  .HasForeignKey(e => e.InvoiceId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.Property(e => e.TotalGrossWeight).HasPrecision(18, 4);
            entity.Property(e => e.TotalNetWeight).HasPrecision(18, 4);
        });

        modelBuilder.Entity<PackingListItem>(entity =>
        {
            entity.HasOne(e => e.PackingList)
                  .WithMany(pl => pl.Items)
                  .HasForeignKey(e => e.PackingListId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.WeightPerUnit).HasPrecision(18, 4);
            entity.Property(e => e.TotalWeight).HasPrecision(18, 4);
        });

        // ========== Document ==========
        modelBuilder.Entity<Document>(entity =>
        {
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.Documents)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(e => new { e.EntityType, e.EntityId });
        });

        // ========== Booking ==========
        modelBuilder.Entity<Booking>(entity =>
        {
            entity.HasIndex(e => e.BookingNumber).IsUnique();
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.Bookings)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ========== Container ==========
        modelBuilder.Entity<Container>(entity =>
        {
            entity.HasIndex(e => e.ContainerNumber).IsUnique();
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.Containers)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.PayloadWeight).HasPrecision(18, 4);
            entity.Property(e => e.TareWeight).HasPrecision(18, 4);
        });

        // ========== CustomsDeclaration ==========
        modelBuilder.Entity<CustomsDeclaration>(entity =>
        {
            entity.HasIndex(e => e.DeclarationNumber).IsUnique();
            entity.HasOne(e => e.Shipment)
                  .WithMany(s => s.CustomsDeclarations)
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // ========== ProductPurchasePrice ==========
        modelBuilder.Entity<ProductPurchasePrice>(e => {
            e.HasKey(x => x.Id);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Supplier).WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.SetNull);
            e.HasIndex(x => new { x.ProductId, x.IsActive });
            e.Property(x => x.UnitPrice).HasColumnType("decimal(18,4)");
        });

        // ========== ProductSalePrice ==========
        modelBuilder.Entity<ProductSalePrice>(e => {
            e.HasKey(x => x.Id);
            e.HasOne(x => x.PurchasePrice).WithMany().HasForeignKey(x => x.PurchasePriceId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.PurchasePriceId, x.IsActive });
            e.Property(x => x.UnitPrice).HasColumnType("decimal(18,4)");
            e.Property(x => x.ExchangeRate).HasColumnType("decimal(18,4)");
        });

        // ========== AuditLog ==========
        modelBuilder.Entity<AuditLog>(entity =>
        {
            entity.HasIndex(e => e.Timestamp);
            entity.HasIndex(e => e.UserId);
        });

        // ========== CompanyProfile (Party A) ==========
        modelBuilder.Entity<CompanyProfile>(entity =>
        {
            entity.HasIndex(e => e.IsDefault);
        });

        // ========== ExportDocumentPack ==========
        modelBuilder.Entity<ExportDocumentPack>(entity =>
        {
            entity.HasIndex(e => e.ShipmentId).IsUnique();
            entity.HasOne(e => e.Shipment)
                  .WithMany()
                  .HasForeignKey(e => e.ShipmentId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.CompanyProfile)
                  .WithMany()
                  .HasForeignKey(e => e.CompanyProfileId)
                  .OnDelete(DeleteBehavior.SetNull);
        });

        // ========== ExportPackingLot ==========
        modelBuilder.Entity<ExportPackingLot>(entity =>
        {
            entity.HasIndex(e => new { e.ExportDocumentPackId, e.LotOrder });
            entity.HasOne(e => e.ExportDocumentPack)
                  .WithMany(p => p.Lots)
                  .HasForeignKey(e => e.ExportDocumentPackId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.UnitPrice).HasColumnType("decimal(18,4)");
            entity.Property(e => e.WeightPerCone).HasColumnType("decimal(18,4)");
            entity.Property(e => e.TotalNetWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.TotalGrossWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.TotalAmount).HasColumnType("decimal(18,4)");
        });

        // ========== ExportPackingCarton ==========
        modelBuilder.Entity<ExportPackingCarton>(entity =>
        {
            entity.HasIndex(e => new { e.ExportPackingLotId, e.SortOrder });
            entity.HasOne(e => e.ExportPackingLot)
                  .WithMany(l => l.Cartons)
                  .HasForeignKey(e => e.ExportPackingLotId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.NetWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.GrossWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.WeightPerCone).HasColumnType("decimal(18,4)");
        });

        // ========== ExportPackUploadHistory ==========
        modelBuilder.Entity<ExportPackUploadHistory>(entity =>
        {
            entity.HasIndex(e => new { e.ExportDocumentPackId, e.UploadedAt });
            entity.HasOne(e => e.ExportDocumentPack)
                  .WithMany(p => p.UploadHistories)
                  .HasForeignKey(e => e.ExportDocumentPackId)
                  .OnDelete(DeleteBehavior.Cascade);
            entity.Property(e => e.TotalNetWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.TotalGrossWeight).HasColumnType("decimal(18,4)");
            entity.Property(e => e.TotalValue).HasColumnType("decimal(18,4)");
        });

        // ========== Seed Data ==========
        SeedData(modelBuilder);
    }

    private static void SeedData(ModelBuilder modelBuilder)
    {
        var adminRoleId = Guid.Parse("11111111-1111-1111-1111-111111111111");
        var staffRoleId = Guid.Parse("22222222-2222-2222-2222-222222222222");
        var viewerRoleId = Guid.Parse("33333333-3333-3333-3333-333333333333");
        var accountantRoleId = Guid.Parse("44444444-4444-4444-4444-444444444444");

        modelBuilder.Entity<Role>().HasData(
            new Role { Id = adminRoleId, Name = "Admin", Description = "Quản trị hệ thống", CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) },
            new Role { Id = staffRoleId, Name = "Staff", Description = "Nhân viên XNK", CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) },
            new Role { Id = viewerRoleId, Name = "Viewer", Description = "Chỉ xem dữ liệu", CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) },
            new Role { Id = accountantRoleId, Name = "Accountant", Description = "Kế toán", CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) }
        );

        // Admin user: admin / Admin@123
        // BCrypt hash for "Admin@123"
        var adminUserId = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        modelBuilder.Entity<User>().HasData(
            new User
            {
                Id = adminUserId,
                FullName = "System Admin",
                Username = "admin",
                Email = "admin@xnk.local",
                PasswordHash = "$2a$11$K5qMbK1XzFfZ4YjKYfYQO.W8vL1VcWuR1NeXcW8lS3TA5V5hK5fOC", // Admin@123
                Department = "IT",
                Position = "Administrator",
                IsActive = true,
                RoleId = adminRoleId,
                CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)
            }
        );
    }
}
