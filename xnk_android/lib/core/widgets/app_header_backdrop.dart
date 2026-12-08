import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../theme/appearance_provider.dart';

/// Curved hero header backdrop shared by Home, Login, Splash & Profile banner.
/// Supports:
/// 1. Syncing with App Primary Color (3-stop gradient + subtle ambient glow)
/// 2. Separate custom RGB gradient color
/// 3. Local cropped photo with dark readability scrim so text stays crystal clear
class AppHeaderBackdrop extends ConsumerWidget {
  final double? height;
  final EdgeInsetsGeometry? padding;
  final BorderRadius borderRadius;
  final Widget? child;
  final List<Color>? overrideGradient;
  final bool ignoreImage;

  const AppHeaderBackdrop({
    super.key,
    this.height,
    this.padding,
    this.borderRadius = const BorderRadius.vertical(bottom: Radius.circular(28)),
    this.child,
    this.overrideGradient,
    this.ignoreImage = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final app = ref.watch(appearanceProvider);
    final hasImage = !ignoreImage && overrideGradient == null && app.hasHeaderImage;
    final imagePath = app.headerImagePath;
    final gradientColors = overrideGradient ?? app.headerGradient;

    final gradientBg = Stack(
      fit: StackFit.expand,
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: gradientColors,
            ),
          ),
        ),
        // Subtle ambient light orbs for depth without clutter
        Positioned(
          top: -42,
          right: -28,
          child: IgnorePointer(
            child: Container(
              width: 170,
              height: 170,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(
                  colors: [
                    Colors.white.withValues(alpha: 0.16),
                    Colors.white.withValues(alpha: 0.0),
                  ],
                ),
              ),
            ),
          ),
        ),
        Positioned(
          bottom: -55,
          left: -32,
          child: IgnorePointer(
            child: Container(
              width: 150,
              height: 150,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(
                  colors: [
                    Colors.white.withValues(alpha: 0.10),
                    Colors.white.withValues(alpha: 0.0),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );

    final bg = hasImage && imagePath != null
        ? Stack(
            fit: StackFit.expand,
            children: [
              Image.file(
                File(imagePath),
                fit: BoxFit.cover,
                filterQuality: FilterQuality.medium,
                errorBuilder: (_, _, _) => gradientBg,
              ),
              _buildReadabilityScrim(),
            ],
          )
        : gradientBg;

    if (height != null && child == null) {
      return ClipRRect(
        borderRadius: borderRadius,
        child: SizedBox(width: double.infinity, height: height, child: bg),
      );
    }

    return ClipRRect(
      borderRadius: borderRadius,
      child: Stack(
        children: [
          Positioned.fill(child: bg),
          SizedBox(
            width: double.infinity,
            height: height,
            child: Padding(padding: padding ?? EdgeInsets.zero, child: child),
          ),
        ],
      ),
    );
  }

  static Widget _buildReadabilityScrim() {
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Colors.black.withValues(alpha: 0.44),
            Colors.black.withValues(alpha: 0.22),
            Colors.black.withValues(alpha: 0.52),
          ],
          stops: const [0.0, 0.5, 1.0],
        ),
      ),
    );
  }
}
