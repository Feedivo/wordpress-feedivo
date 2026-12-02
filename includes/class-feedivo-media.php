<?php
/**
 * Sideloads post media into the media library: images, video posters and video
 * files; embed-only videos keep just the poster.
 *
 * @package Feedivo
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Feedivo_Media {

	const META_KEY = '_feedivo_media_key';

	/**
	 * Marks media the plugin manages in the media library.
	 *
	 * @param array   $fields Attachment form fields.
	 * @param WP_Post $post   Attachment.
	 * @return array
	 */
	public static function field_note( $fields, $post ) {
		if ( $post instanceof WP_Post && '' !== (string) get_post_meta( $post->ID, self::META_KEY, true ) ) {
			$fields['feedivo'] = array(
				'label' => 'Feedivo',
				'input' => 'html',
				'html'  => '<p class="description">' . esc_html__( 'Added by Feedivo together with a social post. It is updated and removed with that post, so it cannot be deleted here.', 'feedivo' ) . '</p>',
			);
		}
		return $fields;
	}

	public static function sync_post_media( int $post_id, array $api_post, string $source_key ) {
		$items = self::media_items( $api_post );
		if ( array() === $items ) {
			Feedivo_Post_Type::merge_data( $post_id, array( 'gallery' => array(), 'video' => 0 ) );
			return true;
		}

		$first_error = null;
		$gallery_ids = array();
		$video_id    = 0;
		$keys        = array();

		foreach ( $items as $item ) {
			$key      = sha1( $source_key . ':' . $item['position'] . ':' . $item['variant'] );
			$keys[]   = $key;
			$existing = self::find_attachment( $key );

			$attachment = ( null !== $existing )
				? $existing
				: self::sideload( $item['url'], $post_id, $key );

			if ( is_wp_error( $attachment ) ) {
				if ( null === $first_error ) {
					$first_error = $attachment;
				}
				continue;
			}

			if ( 'video' === $item['variant'] ) {
				if ( 0 === $video_id ) {
					$video_id = (int) $attachment;
				}
			} else {
				$gallery_ids[] = (int) $attachment;
			}
		}

		Feedivo_Post_Type::merge_data(
			$post_id,
			array(
				'gallery' => array_map( 'intval', $gallery_ids ),
				'video'   => $video_id,
			)
		);
		if ( array() !== $gallery_ids ) {
			set_post_thumbnail( $post_id, $gallery_ids[0] );
		}

		self::describe( $post_id, $gallery_ids, $video_id );
		self::delete_stale( $post_id, $keys );

		return null === $first_error ? true : $first_error;
	}

	/**
	 * False when an attachment the post points to no longer exists.
	 *
	 * @param int $post_id Synced post.
	 * @return bool
	 */
	public static function attachments_intact( int $post_id ) {
		$data = Feedivo_Post_Type::get_data( $post_id );
		$ids  = array_map( 'intval', (array) ( $data['gallery'] ?? array() ) );
		if ( ! empty( $data['video'] ) ) {
			$ids[] = (int) $data['video'];
		}

		foreach ( $ids as $id ) {
			if ( 'attachment' !== get_post_type( $id ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Title and description from the post, alt text from platform and date. An
	 * alt text promises what the image shows, and a caption rarely does.
	 *
	 * @param int        $post_id     Synced post.
	 * @param array<int> $gallery_ids Image attachments in order.
	 * @param int        $video_id    Video attachment or 0.
	 */
	private static function describe( int $post_id, array $gallery_ids, int $video_id ) {
		$post = get_post( $post_id );
		if ( ! $post instanceof WP_Post ) {
			return;
		}

		$title       = (string) $post->post_title;
		$description = trim( html_entity_decode( wp_strip_all_tags( (string) $post->post_content ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		$alt         = Feedivo_Post_Type::image_alt( $post );
		$total       = count( $gallery_ids );

		foreach ( $gallery_ids as $index => $attachment_id ) {
			$name = $title;
			if ( $total > 1 ) {
				/* translators: 1: post title, 2: image number, 3: number of images */
				$name = sprintf( __( '%1$s (image %2$d of %3$d)', 'feedivo' ), $title, $index + 1, $total );
			}
			self::update_attachment( $attachment_id, $name, $description );
			if ( get_post_meta( $attachment_id, '_wp_attachment_image_alt', true ) !== $alt ) {
				update_post_meta( $attachment_id, '_wp_attachment_image_alt', $alt );
			}
		}

		if ( $video_id > 0 ) {
			self::update_attachment( $video_id, $title, $description );
		}
	}

	private static function update_attachment( int $attachment_id, string $title, string $description ) {
		$current = get_post( $attachment_id );
		if ( ! $current instanceof WP_Post ) {
			return;
		}
		if ( $current->post_title === $title && $current->post_content === $description ) {
			return;
		}

		wp_update_post(
			array(
				'ID'           => $attachment_id,
				'post_title'   => $title,
				'post_content' => $description,
			)
		);
	}

	/**
	 * Remove files the post no longer carries, for example a slide taken out of
	 * a carousel.
	 *
	 * @param int           $post_id Synced post.
	 * @param array<string> $keys    Media keys still in use.
	 */
	private static function delete_stale( int $post_id, array $keys ) {
		$attachments = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_parent'    => $post_id,
				'post_status'    => 'any',
				'posts_per_page' => -1,
				'fields'         => 'ids',
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- scoped to one post's own attachments.
				'meta_key'       => self::META_KEY,
				'meta_compare'   => 'EXISTS',
			)
		);

		foreach ( $attachments as $attachment_id ) {
			if ( ! in_array( (string) get_post_meta( (int) $attachment_id, self::META_KEY, true ), $keys, true ) ) {
				wp_delete_attachment( (int) $attachment_id, true );
			}
		}
	}

	/**
	 * Only the sizes feeds and post pages use; every other registered size would
	 * cost disk space and processing time for nothing.
	 *
	 * @param array $sizes Size definitions WordPress is about to generate.
	 * @return array
	 */
	public static function limit_sizes( $sizes ) {
		return array_intersect_key(
			(array) $sizes,
			array_flip( array( 'thumbnail', 'medium', 'medium_large', 'large', 'post-thumbnail' ) )
		);
	}

	public static function delete_post_attachments( int $post_id ) {
		$attachments = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_parent'    => $post_id,
				'post_status'    => 'any',
				'posts_per_page' => -1,
				'fields'         => 'ids',
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- scoped to one post's own attachments.
				'meta_key'       => self::META_KEY,
				'meta_compare'   => 'EXISTS',
			)
		);

		foreach ( $attachments as $attachment_id ) {
			wp_delete_attachment( (int) $attachment_id, true );
		}
	}

	/**
	 * Normalise the API payload into a flat sideload list.
	 *
	 * @param array $api_post Post payload.
	 * @return array<int, array{url:string, variant:string}>
	 */
	private static function media_items( array $api_post ) {
		$raw = ! empty( $api_post['media'] ) && is_array( $api_post['media'] )
			? $api_post['media']
			: array(
				array(
					'url'           => $api_post['media_url'] ?? '',
					'thumbnail_url' => $api_post['thumbnail_url'] ?? '',
					'type'          => $api_post['type'] ?? 'image',
				),
			);

		$items = array();
		foreach ( array_values( $raw ) as $position => $media ) {
			$is_video = ( $media['type'] ?? 'image' ) === 'video';
			$main     = (string) ( $media['url'] ?? '' );
			$thumb    = (string) ( $media['thumbnail_url'] ?? '' );

			if ( $is_video ) {
				if ( '' !== $thumb ) {
					$items[] = array( 'position' => $position, 'variant' => 'thumb', 'url' => $thumb );
				}

				if ( '' !== $main && empty( $media['embed_url'] ) ) {
					$items[] = array( 'position' => $position, 'variant' => 'video', 'url' => $main );
				}
			} else {
				$url = '' !== $main ? $main : $thumb;
				if ( '' !== $url ) {
					$items[] = array( 'position' => $position, 'variant' => 'full', 'url' => $url );
				}
			}
		}

		return $items;
	}

	private static function find_attachment( string $media_key ) {
		$found = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_status'    => 'any',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- identity lookup; the only way to recognise an already-sideloaded file.
				'meta_key'       => self::META_KEY,
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- see above.
				'meta_value'     => $media_key,
			)
		);

		return array() === $found ? null : (int) $found[0];
	}

	private static function sideload( string $url, int $post_id, string $media_key ) {
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';

		$tmp = download_url( $url, 60 );
		if ( is_wp_error( $tmp ) ) {
			return $tmp;
		}

		$name = basename( (string) wp_parse_url( $url, PHP_URL_PATH ) );
		if ( '' === $name || ! preg_match( '/\.(jpe?g|png|gif|webp|mp4|mov)$/i', $name ) ) {
			$ext  = preg_match( '/\.(mp4|mov)(\?|$)/i', (string) $url ) ? 'mp4' : 'jpg';
			$name = 'feedivo-' . substr( $media_key, 0, 12 ) . '.' . $ext;
		}

		add_filter( 'intermediate_image_sizes_advanced', array( __CLASS__, 'limit_sizes' ) );
		$attachment_id = media_handle_sideload(
			array(
				'name'     => $name,
				'tmp_name' => $tmp,
			),
			$post_id
		);
		remove_filter( 'intermediate_image_sizes_advanced', array( __CLASS__, 'limit_sizes' ) );

		if ( is_wp_error( $attachment_id ) ) {
			wp_delete_file( $tmp );
			return $attachment_id;
		}

		update_post_meta( $attachment_id, self::META_KEY, $media_key );

		return (int) $attachment_id;
	}
}
