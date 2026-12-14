<?php
/**
 * "Load more" endpoint: pages through the locally synced posts.
 *
 * @package Feedivo
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Feedivo_Ajax {

	public static function init() {
		add_action( 'wp_ajax_feedivo_load_more', array( __CLASS__, 'load_more' ) );
		add_action( 'wp_ajax_nopriv_feedivo_load_more', array( __CLASS__, 'load_more' ) );
	}

	/**
	 * Public and read-only, so it takes no nonce: one printed into a cached page expires with it.
	 */
	public static function load_more() {
		// phpcs:disable WordPress.Security.NonceVerification.Missing -- read-only request for public feed items; both values are cast to integers.
		$term_id = isset( $_POST['term'] ) ? (int) $_POST['term'] : 0;
		$page    = isset( $_POST['page'] ) ? max( 1, (int) $_POST['page'] ) : 1;
		// phpcs:enable WordPress.Security.NonceVerification.Missing

		$renderer = new Feedivo_Renderer();
		$term     = $renderer->resolve_term( $term_id );

		if ( null === $term ) {
			wp_send_json_error( array( 'code' => 'unknown_feed' ), 404 );
		}

		$settings = $renderer->settings_for_term( $term );
		$query    = $renderer->query( $term, $settings['limit'], $page );

		wp_send_json_success(
			array(
				'html'     => $renderer->render_items( $query, $settings ),
				'has_more' => $page < (int) $query->max_num_pages,
			)
		);
	}
}
